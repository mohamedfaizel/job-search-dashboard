import { KEY_SERVICES, serviceGuide } from './keyServices';

const byId = (id: string) => KEY_SERVICES.find((service) => service.id === id)!;

describe('serviceGuide', () => {
  it('gives each service the guide that explains it', () => {
    expect(serviceGuide(byId('ANTHROPIC'))).toBe('claudeKey');
    expect(serviceGuide(byId('HUNTER'))).toBe('hunterKey');
    expect(serviceGuide(byId('ARBEITSAGENTUR'))).toBe('freeSources');
    expect(serviceGuide(byId('MATCHER'))).toBe('resumeMatch');
  });
});
