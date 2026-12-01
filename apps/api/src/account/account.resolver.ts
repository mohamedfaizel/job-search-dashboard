import { Args, Context, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { Request, Response } from 'express';
import { AuthLimits } from '../auth/attempt-limiter';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { SESSION_COOKIE, sessionCookieOptions } from '../auth/session';
import { DeleteMyAccountInput } from './account.model';
import { AccountService } from './account.service';

interface GqlContext {
  req?: Request;
  res: Response;
}

/** The password check counts like a login try, so a stolen cookie can't be used to guess it. */
const limits = new AuthLimits(process.env['NODE_ENV'] !== 'test');

/** Settings › Account. Everything here is about the logged-in user only. */
@Resolver()
export class AccountResolver {
  constructor(private readonly account: AccountService) {}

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
    const key = limits.logIn(ctx.req?.ip ?? 'unknown', input.email);
    await this.account.deleteMyAccount(user.id, input.email, input.password);
    limits.loggedIn(key);
    // Every login row went with the account; this clears the cookie in this browser too.
    const { httpOnly, sameSite, secure, path } = sessionCookieOptions();
    ctx.res.clearCookie(SESSION_COOKIE, { httpOnly, sameSite, secure, path });
    return true;
  }
}
