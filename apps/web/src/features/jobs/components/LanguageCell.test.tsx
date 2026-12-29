import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Intl } from '@/test/intl';
import { LanguageCell } from './columns';

function cell(code: string | null, level: string | null) {
  render(
    <Intl locale="en">
      <LanguageCell code={code} level={level} />
    </Intl>,
  );
}

describe('Language column', () => {
  it('shows the German level a German ad asks for', () => {
    cell('de', 'C1');
    expect(screen.getByText('German · C1')).toBeInTheDocument();
  });

  it('adds the German an English ad needs, with ≈ for a guessed level', () => {
    cell('en', '~B2');
    expect(screen.getByText('English')).toBeInTheDocument();
    expect(screen.getByText('German ≈B2')).toBeInTheDocument();
  });

  it('shows only the language when the ad names no level, and a dash with nothing', () => {
    cell('fr', null);
    expect(screen.getByText('French')).toBeInTheDocument();
    cell(null, null);
    expect(screen.getByText('–')).toBeInTheDocument();
  });
});
