describe('Intl.PluralRules on the phone', () => {
  it('is added when the engine has none, with English and German rules', () => {
    const real = Intl.PluralRules;
    // Like Hermes: no PluralRules at all.
    delete (Intl as { PluralRules?: unknown }).PluralRules;
    try {
      jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        require('./intl-polyfill');
      });
      expect(new Intl.PluralRules('de').select(1)).toBe('one');
      expect(new Intl.PluralRules('en').select(7)).toBe('other');
    } finally {
      Object.defineProperty(Intl, 'PluralRules', {
        value: real,
        writable: true,
        configurable: true,
      });
    }
  });
});
