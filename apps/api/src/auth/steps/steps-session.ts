import { Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { User } from '../../generated/prisma/client';
import { AuthService } from '../auth.service';
import { SESSION_COOKIE, sessionCookieOptions } from '../session';
import type { AuthStep } from './steps.model';
import { AuthNext } from './steps.model';
import { LoginStepsService } from './steps.service';

export interface GqlContext {
  req?: Request;
  res: Response;
}

/** The caller's address; behind a proxy it is the visitor's own ("trust proxy" in configure-app.ts). */
export const addressOf = (ctx: { req?: Request }) => ctx.req?.ip ?? 'unknown';

/**
 * The last part of every login: once a step says DONE, the session cookie is set. Steps before
 * that set nothing, so a password alone never logs in an account that needs a code.
 */
@Injectable()
export class StepsSession {
  constructor(
    private readonly auth: AuthService,
    private readonly steps: LoginStepsService,
  ) {}

  next(user: User): Promise<AuthStep> {
    return this.steps.next(user);
  }

  async finish(step: AuthStep, ctx: { res: Response }): Promise<AuthStep> {
    if (step.next === AuthNext.DONE && step.user) {
      await this.setCookie(step.user, ctx.res);
    }
    return step;
  }

  async setCookie(user: Pick<User, 'id' | 'role'>, res: Response): Promise<void> {
    res.cookie(SESSION_COOKIE, await this.auth.sessionToken(user), sessionCookieOptions());
  }
}
