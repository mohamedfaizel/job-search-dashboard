import { BadRequestException } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { AdzunaClient } from '../adzuna/adzuna.client';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { UserModel } from '../auth/auth.model';
import { toUserModel } from '../auth/auth.service';
import { apiError } from '../common/api-error';
import { getErrorMessage } from '../common/errors';
import { AiProvider } from '../generated/prisma/enums';
import { JobHunterClient } from '../jobhunter/jobhunter.client';
import { apiCodeOf, JSearchClient, limitReached } from '../jsearch/jsearch.client';
import type { BraveProblem } from '../people/brave.client';
import { BraveClient, BraveError } from '../people/brave.client';
import { HunterClient, HunterError } from '../people/hunter.client';
import { PrismaService } from '../prisma/prisma.service';
import { TheJobsApiClient } from '../thejobsapi/thejobsapi.client';
import { AI_PROVIDERS, checkAiKey, providerOfKind } from './ai-providers';
import {
  ApiKeyKind,
  ApiKeyModel,
  ApiKeyTestModel,
  SaveApiKeyInput,
  SetMonthlyLimitInput,
} from './api-keys.model';
import { ApiKeysService } from './api-keys.service';

/** Settings > API keys. Everything is about the logged-in user's own keys. */
/** What a failed Hunter key test says. */
const HUNTER_TEST_ERRORS: Record<HunterError['problem'], string> = {
  KEY_INVALID: 'Hunter does not accept this key.',
  NO_CREDITS: 'Hunter says the plan has no searches left this month.',
  RATE_LIMIT: 'Hunter is busy. Try again in a minute.',
  BAD_REQUEST: 'Hunter could not read the request. Try again later.',
  NOT_ALLOWED: 'Hunter refused the request.',
  UNREACHABLE: 'Hunter did not answer. Try again later.',
};

/** What a failed Brave key test says. */
const BRAVE_TEST_ERRORS: Record<BraveProblem, string> = {
  KEY_INVALID: 'Brave does not accept this key.',
  NO_CREDITS: 'Brave says the plan has no searches left.',
  BUSY: 'Brave is busy. Try again in a moment.',
  UNREACHABLE: 'Brave did not answer. Try again later.',
};

@Resolver()
export class ApiKeysResolver {
  constructor(
    private readonly keys: ApiKeysService,
    private readonly jobHunter: JobHunterClient,
    private readonly jsearch: JSearchClient,
    private readonly adzuna: AdzunaClient,
    private readonly hunter: HunterClient,
    private readonly brave: BraveClient,
    private readonly prisma: PrismaService,
    private readonly theJobsApi: TheJobsApiClient,
  ) {}

  @Query(() => [ApiKeyModel], { description: 'Your saved keys (only their last 4 characters).' })
  myApiKeys(@CurrentUser() user: SessionUser): Promise<ApiKeyModel[]> {
    return this.keys.list(user.id);
  }

  @Mutation(() => ApiKeyModel, { description: 'Saves or replaces one of your keys.' })
  saveApiKey(
    @CurrentUser() user: SessionUser,
    @Args('input') input: SaveApiKeyInput,
  ): Promise<ApiKeyModel> {
    return this.keys.save(user.id, input.kind, input.value, input.model ?? null);
  }

  @Mutation(() => ApiKeyModel, {
    description: 'Changes the AI model used with a saved key. Empty means the default model.',
  })
  setApiKeyModel(
    @CurrentUser() user: SessionUser,
    @Args('kind', { type: () => ApiKeyKind }) kind: ApiKeyKind,
    @Args('model', { type: () => String, nullable: true }) model: string | null,
  ): Promise<ApiKeyModel> {
    return this.keys.setModel(user.id, kind, model);
  }

  @Mutation(() => UserModel, {
    description:
      'Picks your AI: Claude, OpenAI, Gemini or Amazon Nova, for the AI score and the copy-and-open buttons.',
  })
  async setAiProvider(
    @CurrentUser() user: SessionUser,
    @Args('provider', { type: () => AiProvider }) provider: AiProvider,
  ): Promise<UserModel> {
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { aiProvider: provider },
    });
    await this.keys.forgetMatcherFailure(user.id);
    return toUserModel(updated);
  }

  @Mutation(() => UserModel, {
    description:
      'Picks your backup AI (any AI other than your main one) or turns it off (null): asked once when your AI hits its limit, is busy or refuses the key.',
  })
  async setAiBackup(
    @CurrentUser() user: SessionUser,
    @Args('provider', { type: () => AiProvider, nullable: true }) provider: AiProvider | null,
  ): Promise<UserModel> {
    // Any AI can be the backup, but not your main AI itself: that would only ask it twice.
    if (provider !== null) {
      const { aiProvider } = await this.prisma.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { aiProvider: true },
      });
      if (provider === aiProvider) {
        throw apiError(
          BadRequestException,
          'AI_BACKUP_INVALID',
          'The backup AI must be another AI than your main one.',
        );
      }
    }
    return toUserModel(
      await this.prisma.user.update({ where: { id: user.id }, data: { aiBackup: provider } }),
    );
  }

  @Mutation(() => ApiKeyModel, {
    description: 'JSearch: sets the requests a month your plan allows. Empty means 200.',
  })
  setApiKeyLimit(
    @CurrentUser() user: SessionUser,
    @Args('input') input: SetMonthlyLimitInput,
  ): Promise<ApiKeyModel> {
    return this.keys.setMonthlyLimit(user.id, input.kind, input.limit ?? null);
  }

  @Mutation(() => ApiKeyModel, {
    description: 'Switches a job board key off ("Find jobs" skips it) or on again. The key stays.',
  })
  setApiKeyPaused(
    @CurrentUser() user: SessionUser,
    @Args('kind', { type: () => ApiKeyKind }) kind: ApiKeyKind,
    @Args('paused') paused: boolean,
  ): Promise<ApiKeyModel> {
    return this.keys.setPaused(user.id, kind, paused);
  }

  @Mutation(() => Boolean, { description: 'Deletes one of your keys.' })
  deleteApiKey(
    @CurrentUser() user: SessionUser,
    @Args('kind', { type: () => ApiKeyKind }) kind: ApiKeyKind,
  ): Promise<boolean> {
    return this.keys.remove(user.id, kind);
  }

  @Mutation(() => ApiKeyTestModel, {
    description:
      'Tries a saved key: JobHunter with a one-job search (at most 1 credit), JSearch with one search (1 request), Adzuna with one search (1 call), The Jobs API with one count (1 request, no jobs), Brave with one 1-result search (1 request), Claude, OpenAI, Gemini and Amazon Nova by listing their models (free).',
  })
  async testApiKey(
    @CurrentUser() user: SessionUser,
    @Args('kind', { type: () => ApiKeyKind }) kind: ApiKeyKind,
  ): Promise<ApiKeyTestModel> {
    const secret = await this.keys.secret(user.id, kind);
    if (!secret) return { ok: false, credits: null, error: 'No key saved.' };
    const provider = providerOfKind(kind);
    if (provider) {
      const saved = (await this.keys.list(user.id)).find((key) => key.kind === kind);
      const model = saved?.model ?? AI_PROVIDERS[provider].defaultModel;
      const error = await checkAiKey(provider, secret, model);
      return { ok: error === null, credits: null, error };
    }
    if (kind === 'JSEARCH') return this.testJSearch(user.id, secret);
    if (kind === 'HUNTER') return this.testHunter(secret);
    if (kind === 'BRAVE') return this.testBrave(secret);
    if (kind === 'THEJOBSAPI') return this.testTheJobsApi(user.id, secret);
    if (kind === 'ADZUNA') {
      try {
        await this.adzuna.search({ country: 'de', title: 'developer', perPage: 1 }, secret);
        return { ok: true, credits: null, error: null };
      } catch (error) {
        return { ok: false, credits: null, error: getErrorMessage(error) };
      }
    }
    try {
      const page = await this.jobHunter.searchJobs({ limit: 1, posted_at_max_age_days: 1 }, secret);
      const credits = page.metadata.credits_remaining;
      await this.keys.noteCredits(user.id, kind, credits);
      return { ok: true, credits, error: null };
    } catch (error) {
      return { ok: false, credits: null, error: getErrorMessage(error) };
    }
  }

  /** Hunter's account page: free, spends no search. */
  private async testHunter(key: string): Promise<ApiKeyTestModel> {
    try {
      await this.hunter.check(key);
      return { ok: true, credits: null, error: null };
    } catch (error) {
      const problem = error instanceof HunterError ? error.problem : 'UNREACHABLE';
      return { ok: false, credits: null, error: HUNTER_TEST_ERRORS[problem] };
    }
  }

  /** Brave has no free check: one search with 1 result, 1 request of the user's plan. */
  private async testBrave(key: string): Promise<ApiKeyTestModel> {
    try {
      await this.brave.search(key, 'Job Search Hunter', 1);
      return { ok: true, credits: null, error: null };
    } catch (error) {
      const problem = error instanceof BraveError ? error.problem : 'UNREACHABLE';
      return { ok: false, credits: null, error: BRAVE_TEST_ERRORS[problem] };
    }
  }

  /** A count of jobs: 1 request of the plan, no jobs. Shows what is left this month. */
  private async testTheJobsApi(userId: number, key: string): Promise<ApiKeyTestModel> {
    try {
      const usage = await this.theJobsApi.check(key);
      await this.keys.noteTheJobsApi(userId, usage);
      return { ok: true, credits: usage.jobsLeft, error: null };
    } catch (error) {
      return { ok: false, credits: null, error: getErrorMessage(error) };
    }
  }

  /** One small search in Germany: 1 request of your plan, counted like any other. */
  private async testJSearch(userId: number, key: string): Promise<ApiKeyTestModel> {
    try {
      const usage = await this.keys.jsearchUsage(userId);
      if (usage?.limitReached) throw limitReached();
      await this.keys.countJSearch(userId);
      await this.jsearch.search({ query: 'developer in Berlin', country: 'de' }, key);
      return { ok: true, credits: null, error: null };
    } catch (error) {
      if (apiCodeOf(error) === 'JSEARCH_LIMIT_REACHED') {
        await this.keys.blockJSearch(userId);
      }
      return { ok: false, credits: null, error: getErrorMessage(error) };
    }
  }
}
