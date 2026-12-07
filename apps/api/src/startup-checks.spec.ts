import { describe, expect, it } from 'vitest';
import { checkProductionSecrets } from './startup-checks';

const example = 'postgresql://jobsearch:jobsearch@localhost:5432/jobsearch';

describe('checkProductionSecrets', () => {
  it('stops a production start that uses the example database password', () => {
    expect(() => {
      checkProductionSecrets({ NODE_ENV: 'production', DATABASE_URL: example });
    }).toThrow(/default password/);
  });

  it('allows the example password on your PC (not production)', () => {
    expect(() => {
      checkProductionSecrets({ NODE_ENV: 'development', DATABASE_URL: example });
    }).not.toThrow();
  });

  it('stops production with the example Redis password or no REDIS_URL', () => {
    const strong = 'postgresql://jobsearch:s3cret-Long@db:5432/jobsearch';
    const bad = [undefined, ' ', 'redis://:jobsearch@redis:6379', 'rediss://app:jobsearch@r:6380'];
    for (const REDIS_URL of bad) {
      expect(() => {
        checkProductionSecrets({ NODE_ENV: 'production', DATABASE_URL: strong, REDIS_URL });
      }).toThrow(/REDIS_URL/);
    }
  });

  it('allows production with strong passwords', () => {
    const strong = 'postgresql://jobsearch:s3cret-Long@db:5432/jobsearch';
    const REDIS_URL = 'redis://:An0ther-Long@redis:6379';
    expect(() => {
      checkProductionSecrets({ NODE_ENV: 'production', DATABASE_URL: strong, REDIS_URL });
    }).not.toThrow();
    expect(() => {
      checkProductionSecrets({ NODE_ENV: 'production', REDIS_URL });
    }).not.toThrow();
  });
});
