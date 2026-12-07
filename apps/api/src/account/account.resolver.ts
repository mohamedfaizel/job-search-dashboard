import { Args, Context, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { Request, Response } from 'express';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { SESSION_COOKIE, sessionCookieOptions } from '../auth/session';
import { LimitsService } from '../common/limits/limits.service';
import { DeleteMyAccountInput } from './account.model';
import { AccountService } from './account.service';

interface GqlContext {
  req?: Request;
  res: Response;
}

/** Settings › Account. Everything here is about the logged-in user only. */
@Resolver()
export class AccountResolver {
  constructor(
    private readonly account: AccountService,
    /** The password check counts like a login try, so a stolen cookie can't be used to guess it. */
    private readonly limits: LimitsService,
  ) {}

  @Query(() => String, {
    description: 'All your data as JSON text (my-data.json). No files, keys or passwords',
  })
  myData(@CurrentUser() user: SessionUser): Promise<string> {
    return this.account.myData(user.id);
  }

  @Query(() => Boolean, {
    description: 'True when you are the only admin left: then you can’t delete your account',
  })
  amLastAdmin(@CurrentUser() user: SessionUser): Promise<boolean> {
    return this.account.isLastAdmin(user.id);
  }

  @Mutation(() => Boolean, {
    description: 'Deletes your account and all its data at once, and logs you out everywhere',
  })
  async deleteMyAccount(
    @CurrentUser() user: SessionUser,
    @Args('input') input: DeleteMyAccountInput,
    @Context() ctx: GqlContext,
  ): Promise<boolean> {
    const login = await this.limits.logIn(ctx.req?.ip ?? 'unknown', input.email);
    await this.account.deleteMyAccount(user.id, input.email, input.password);
    await this.limits.loggedIn(login);
    // Every login row went with the account; this clears the cookie in this browser too.
    const { httpOnly, sameSite, secure, path } = sessionCookieOptions();
    ctx.res.clearCookie(SESSION_COOKIE, { httpOnly, sameSite, secure, path });
    return true;
  }
}
