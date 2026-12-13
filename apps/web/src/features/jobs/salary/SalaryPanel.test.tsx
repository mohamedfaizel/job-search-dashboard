import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { Intl } from '@/test/intl';
import { makeJob } from '../test/fixtures';
import { api, offerNote, requests, salary, server } from '../test/server';
import { SalaryPanel } from './SalaryPanel';

function renderPanel(language: string | null = 'en') {
  render(
    <Intl locale="en">
      <DataProvider store={makeStore()} queryClient={createQueryClient()}>
        <SalaryPanel job={makeJob({ language })} active />
      </DataProvider>
    </Intl>,
  );
}

const RESEARCH = {
  currency: 'EUR',
  basis: 'TITLE' as const,
  sampleSize: 12,
  estimatedCount: 3,
  low: 58000,
  median: 66000,
  high: 74000,
  jobMin: 60000,
  jobMax: 70000,
  ask: 74000,
  examples: [{ jobId: 'x1', title: 'Data Analyst', company: 'Nordwind', min: 62000, max: 70000 }],
  expectation: '65k',
  prompt: 'Please help me negotiate',
};

describe('SalaryPanel', () => {
  it('shows the market range and scripts with the suggested ask', async () => {
    salary.current = RESEARCH;
    renderPanel();
    expect(await screen.findByText(/12 ads with a similar title/)).toBeInTheDocument();
    expect(screen.getByText(/3 of them are estimates/)).toBeInTheDocument();
    expect(screen.getByText('€66,000')).toBeInTheDocument();
    expect(screen.getByText('This ad: €60,000 – €70,000')).toBeInTheDocument();
    expect(screen.getByText(/Your saved expectation: 65k/)).toBeInTheDocument();
    expect(screen.getByText(/around €74,000/)).toBeInTheDocument();
  });

  it('updates the scripts from your ask and their offer', async () => {
    salary.current = RESEARCH;
    renderPanel('de');
    const ask = await screen.findByLabelText('Your ask, yearly (EUR)');
    await userEvent.clear(ask);
    await userEvent.type(ask, '80k');
    await userEvent.type(screen.getByLabelText('Their offer, if you have one'), '70000');
    expect(screen.getByText(/etwa 80.000 € brutto/)).toBeInTheDocument();
    expect(screen.getByText(/Angebot über 70.000 €/)).toBeInTheDocument();
    expect(screen.getByText(/Antrittsprämie von 10.000 €/)).toBeInTheDocument();

    await userEvent.clear(ask);
    expect(screen.getByText(/Type the yearly amount/)).toBeInTheDocument();
  });

  it('says when there is nothing to compare with, and copies a script', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.assign(navigator, { clipboard: { writeText } });
    salary.current = {
      ...RESEARCH,
      basis: 'NONE',
      sampleSize: 0,
      low: null,
      median: null,
      high: null,
      expectation: '',
    };
    renderPanel();
    expect(await screen.findByText(/No salaries for similar jobs/)).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: 'Copy' })[0]!);
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('around €74,000'));
    expect(await screen.findByText('Copied')).toBeInTheDocument();
  });

  it('falls back to the job function', async () => {
    salary.current = {
      ...RESEARCH,
      basis: 'FUNCTION',
      estimatedCount: 0,
      jobMin: null,
      jobMax: null,
    };
    renderPanel();
    expect(await screen.findByText(/same job function and country/)).toBeInTheDocument();
    expect(screen.queryByText(/This ad:/)).not.toBeInTheDocument();
  });
});

describe('Offer helper', () => {
  const NOTE = {
    jobId: 'j1',
    notes: '## Your numbers\nAsk for about 74,000 EUR.',
    aiWritten: false,
    offerAmount: null,
    place: null,
    writtenAt: '2026-12-13T10:00:00Z',
  };

  function renderOffer() {
    render(
      <Intl locale="en">
        <DataProvider store={makeStore()} queryClient={createQueryClient()}>
          <SalaryPanel job={makeJob({ id: 'j1', applicationStatus: 'OFFER' })} active />
        </DataProvider>
      </Intl>,
    );
  }

  it('says the notes are being written', async () => {
    salary.current = RESEARCH;
    renderOffer();
    expect(await screen.findByText(/Writing your offer notes/)).toBeInTheDocument();
  });

  it('shows the notes, saves their offer and writes again', async () => {
    salary.current = RESEARCH;
    offerNote.current = NOTE;
    renderOffer();
    const section = await screen.findByRole('region', { name: 'Offer helper' });
    expect(within(section).getByText('Standard tips')).toBeInTheDocument();
    expect(within(section).getByText(/Ask for about 74,000 EUR/)).toBeInTheDocument();

    const amount = within(section).getByLabelText('Their offer, a year (EUR)');
    await userEvent.type(amount, 'abc');
    expect(within(section).getByRole('button', { name: /Save/ })).toBeDisabled();
    await userEvent.clear(amount);
    await userEvent.type(amount, '60000');
    await userEvent.click(within(section).getByRole('button', { name: /Save/ }));
    expect(requests).toContainEqual({
      operation: 'SetOfferAmount',
      variables: { jobId: 'j1', amount: 60000 },
    });
    expect(
      await within(section).findByText('60.000 € is below the middle of the market'),
    ).toBeInTheDocument();

    await userEvent.clear(amount);
    await userEvent.click(within(section).getByRole('button', { name: /Save/ }));
    expect(requests).toContainEqual({
      operation: 'SetOfferAmount',
      variables: { jobId: 'j1', amount: null },
    });

    await userEvent.click(
      within(section).getByRole('button', { name: 'Write the notes again now' }),
    );
    expect(await within(section).findByText('Your AI wrote these')).toBeInTheDocument();
    expect(within(section).getByText('New AI notes')).toBeInTheDocument();
  });

  it('shows an error when the notes cannot be read or saved', async () => {
    salary.current = RESEARCH;
    offerNote.current = NOTE;
    server.use(
      api.mutation('RewriteOfferNotes', () => HttpResponse.json({ errors: [{ message: 'nope' }] })),
    );
    renderOffer();
    const section = await screen.findByRole('region', { name: 'Offer helper' });
    await userEvent.click(
      within(section).getByRole('button', { name: 'Write the notes again now' }),
    );
    expect(await within(section).findByRole('alert')).toBeInTheDocument();
  });

  it('shows a read error', async () => {
    salary.current = RESEARCH;
    server.use(api.query('OfferNote', () => HttpResponse.json({ errors: [{ message: 'nope' }] })));
    renderOffer();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});
