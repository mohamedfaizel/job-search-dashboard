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

  it('allows production with a strong password, or with no URL set', () => {
    const strong = 'postgresql://jobsearch:s3cret-Long@db:5432/jobsearch';
    expect(() => {
      checkProductionSecrets({ NODE_ENV: 'production', DATABASE_URL: strong });
    }).not.toThrow();
    expect(() => {
      checkProductionSecrets({ NODE_ENV: 'production' });
    }).not.toThrow();
  });
});
