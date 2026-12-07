import { Global, Module } from '@nestjs/common';
import { LimitsRedis } from './limits-redis';
import { LimitsService } from './limits.service';

/** Shared limits (login tries, sign-ups, pages read) on Redis. Global: auth, account and job pages use it. */
@Global()
@Module({
  providers: [
    { provide: LimitsRedis, useFactory: () => new LimitsRedis() },
    {
      provide: LimitsService,
      useFactory: (redis: LimitsRedis) => new LimitsService(redis),
      inject: [LimitsRedis],
    },
  ],
  exports: [LimitsRedis, LimitsService],
})
export class LimitsModule {}
