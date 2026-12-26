import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { tipOf } from '../../../test/tips';
import { renderWithData } from '../../profile/test/render';
import { api, requests, server, STYLE } from '../../profile/test/server';
import { LookPanel } from './LookPanel';
import { PickDesign } from './PickDesign';

describe('Pick your design', () => {
  it('saves the look as it is now as your default, then goes away', async () => {
    const user = userEvent.setup();
    server.use(
      api.query('DocumentStyle', () =>
        HttpResponse.json({ data: { documentStyle: { ...STYLE, picked: false } } }),
      ),
    );
    renderWithData(<PickDesign />);
    const use = await screen.findByRole('button', { name: 'Use this design' });
    expect(screen.getByRole('heading', { name: 'Pick your design' })).toBeInTheDocument();
    expect(tipOf(use)).toMatch(/default for every resume and Apply kit/);
    await user.click(use);
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Pick your design' })).toBeNull();
    });
    const saved = requests.find((r) => r.operation === 'UpdateDocumentStyle');
    expect(saved?.variables['input']).toMatchObject({ resumeTemplate: 'classic', font: 'auto' });
  });

  it('says why saving failed', async () => {
    const user = userEvent.setup();
    server.use(
      api.query('DocumentStyle', () =>
        HttpResponse.json({ data: { documentStyle: { ...STYLE, picked: false } } }),
      ),
      api.mutation('UpdateDocumentStyle', () =>
        HttpResponse.json({ errors: [{ message: 'Not saved.' }] }),
      ),
    );
    renderWithData(<PickDesign />);
    await user.click(await screen.findByRole('button', { name: 'Use this design' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Not saved/);
  });

  it('shows nothing once you have picked', async () => {
    const { container } = renderWithData(<PickDesign />);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(container).toBeEmptyDOMElement();
  });

  it('lists the open resume fonts, each in its own type', async () => {
    renderWithData(<LookPanel onSaved={() => {}} />);
    const type = await screen.findByRole('combobox', { name: 'Type' }, { timeout: 5000 });
    const roboto = screen.getByRole('option', { name: 'Roboto' });
    expect(roboto).toHaveStyle({ fontFamily: "'Roboto', sans-serif" });
    expect(screen.getByRole('option', { name: 'EB Garamond' })).toHaveStyle({
      fontFamily: "'EB Garamond', serif",
    });
    expect(screen.queryByRole('option', { name: /Aptos/ })).toBeNull();
    expect(type).toHaveValue('auto');
  });
});
