import { UnauthorizedException } from '@nestjs/common';
import { Args, Context, Mutation, Query, Resolver } from '@nestjs/graphql';
import { apiError } from '../../common/api-error';
import { LimitsService } from '../../common/limits/limits.service';
import type { SessionUser } from '../auth.decorators';
import { CurrentUser, Public } from '../auth.decorators';
import type { GqlContext } from './steps-session';
import { addressOf, StepsSession } from './steps-session';
import {
  AuthNext,
  AuthStep,
  CodeArgs,
  GoogleLoginLink,
  TwoStepSetup,
  TwoStepStatus,
} from './steps.model';
import { LoginStepsService } from './steps.service';

function signedIn(session: SessionUser | undefined): SessionUser {
  if (!session) throw apiError(UnauthorizedException, 'LOGIN_REQUIRED', 'Please log in');
  return session;
}

/**
 * The code screens after Log in / Sign up, Sign in with Google for the phone app, and 2-step
 * login in Settings › Account.
 */
@Resolver()
export class LoginStepsResolver {
  constructor(
    private readonly steps: LoginStepsService,
    private readonly session: StepsSession,
    private readonly limits: LimitsService,
  ) {}

  /** Wrong codes count like wrong passwords, per address and per login. */
  private async guarded(ctx: GqlContext, args: CodeArgs, step: AuthNext): Promise<AuthStep> {
    const tries = await this.limits.logIn(addressOf(ctx), `code:${args.ticket.slice(-24)}`);
    const result = await this.steps.confirm(args.ticket, args.code, step);
    await this.limits.loggedIn(tries);
    return this.session.finish(result, ctx);
  }

  @Public()
  @Mutation(() => AuthStep, { description: 'The 6-digit code from the email' })
  confirmEmailCode(@Args() args: CodeArgs, @Context() ctx: GqlContext): Promise<AuthStep> {
    return this.guarded(ctx, args, AuthNext.EMAIL_CODE);
  }

  @Public()
  @Mutation(() => AuthStep, { description: 'The authenticator code, or a backup code' })
  confirmTwoStepCode(@Args() args: CodeArgs, @Context() ctx: GqlContext): Promise<AuthStep> {
    return this.guarded(ctx, args, AuthNext.TWO_STEP);
  }

  @Public()
  @Mutation(() => AuthStep, { description: 'Email a new code (at most every 45 seconds)' })
  resendEmailCode(@Args('ticket') ticket: string): Promise<AuthStep> {
    return this.steps.resend(ticket);
  }

  @Public()
  @Query(() => GoogleLoginLink, { description: "Google's sign-in page for Sign in with Google" })
  googleLogInUrl(
    @Args('app', { defaultValue: false }) app: boolean,
    @Args('invite', { type: () => String, nullable: true }) invite?: string | null,
  ): GoogleLoginLink {
    return { url: this.steps.googleUrl(app, invite) };
  }

  @Public()
  @Mutation(() => AuthStep, {
    description: 'The phone app finishes Sign in with Google with the code Google sent back',
  })
  async googleLogIn(
    @Args('code') code: string,
    @Args('state') state: string,
    @Context() ctx: GqlContext,
  ): Promise<AuthStep> {
    return this.session.finish(await this.steps.googleFinish(code, state), ctx);
  }

  @Query(() => TwoStepStatus)
  twoStepStatus(@CurrentUser() session: SessionUser | undefined): Promise<TwoStepStatus> {
    return this.steps.twoStepStatus(signedIn(session).id);
  }

  @Mutation(() => TwoStepSetup, { description: 'A new secret and QR code to scan' })
  startTwoStep(@CurrentUser() session: SessionUser | undefined): Promise<TwoStepSetup> {
    return this.steps.startTwoStep(signedIn(session).id);
  }

  @Mutation(() => [String], {
    description: 'Turns 2-step login on with the first code; returns 10 backup codes, once',
  })
  confirmTwoStep(
    @CurrentUser() session: SessionUser | undefined,
    @Args('code') code: string,
  ): Promise<string[]> {
    return this.steps.confirmTwoStep(signedIn(session).id, code);
  }

  @Mutation(() => Boolean, { description: 'Turns 2-step login off; needs a current code' })
  stopTwoStep(
    @CurrentUser() session: SessionUser | undefined,
    @Args('code') code: string,
  ): Promise<boolean> {
    return this.steps.stopTwoStep(signedIn(session).id, code);
  }
}
