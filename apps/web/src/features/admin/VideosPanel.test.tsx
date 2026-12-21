import type { VideoGuide } from '@jobsearch/data';
import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { Intl } from '@/test/intl';
import { api, server } from '@/test/server';
import { moved, VideosPanel } from './components/VideosPanel';

let videos: VideoGuide[] = [];
const sent: { operation: string; variables: Record<string, unknown> }[] = [];
let failAdd: string | null = null;

const video = (id: number, title: string, extra: Partial<VideoGuide> = {}): VideoGuide => ({
  id,
  youtubeId: String(id).padStart(11, 'v'),
  title,
  language: 'ALL',
  visible: true,
  ...extra,
});

beforeEach(() => {
  videos = [video(1, 'Sign up'), video(2, 'Find jobs', { language: 'EN' })];
  sent.length = 0;
  failAdd = null;
  server.use(
    api.query('AdminVideoGuides', () => HttpResponse.json({ data: { adminVideoGuides: videos } })),
    api.mutation('AddVideoGuide', ({ variables }) => {
      sent.push({ operation: 'add', variables });
      if (failAdd) {
        return HttpResponse.json({
          errors: [{ message: 'no', extensions: { apiCode: failAdd, apiParams: {} } }],
        });
      }
      const input = variables['input'] as { title?: string };
      const added = video(3, input.title ?? 'From YouTube');
      videos = [...videos, added];
      return HttpResponse.json({ data: { addVideoGuide: added } });
    }),
    api.mutation('UpdateVideoGuide', ({ variables }) => {
      sent.push({ operation: 'update', variables });
      const input = variables['input'] as Partial<VideoGuide> & { id: number };
      videos = videos.map((v) => (v.id === input.id ? { ...v, ...input } : v));
      return HttpResponse.json({
        data: { updateVideoGuide: videos.find((v) => v.id === input.id) },
      });
    }),
    api.mutation('DeleteVideoGuide', ({ variables }) => {
      sent.push({ operation: 'delete', variables });
      videos = videos.filter((v) => v.id !== variables['id']);
      return HttpResponse.json({ data: { deleteVideoGuide: variables['id'] } });
    }),
    api.mutation('OrderVideoGuides', ({ variables }) => {
      sent.push({ operation: 'order', variables });
      const ids = variables['ids'] as number[];
      videos = ids.map((id) => videos.find((v) => v.id === id) as VideoGuide);
      return HttpResponse.json({ data: { orderVideoGuides: videos } });
    }),
  );
});

function renderPanel(locale: 'en' | 'de' = 'en') {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  render(
    <Intl locale={locale}>
      <DataProvider store={makeStore()} queryClient={queryClient}>
        <VideosPanel />
      </DataProvider>
    </Intl>,
  );
}

const rows = () =>
  within(screen.getByRole('list', { name: 'Video guides' })).getAllByRole('listitem');

describe('Admin › Videos', () => {
  it('moves one id to a new place', () => {
    expect(moved([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(moved([1, 2, 3], 2, 0)).toEqual([3, 1, 2]);
    expect(moved([1], 5, 0)).toEqual([1]);
  });

  it('adds a pasted link with its language; an empty title comes from YouTube', async () => {
    const user = userEvent.setup();
    renderPanel();
    expect(await screen.findByText('Sign up')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Add video' })).toBeDisabled();
    await user.type(screen.getByRole('textbox', { name: 'YouTube link' }), 'https://youtu.be/abc');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Who sees it' }), 'DE');
    await user.click(screen.getByRole('button', { name: 'Add video' }));
    expect(await screen.findByText('Added “From YouTube”.')).toBeVisible();
    expect(sent[0]?.variables['input']).toEqual({ url: 'https://youtu.be/abc', language: 'DE' });
    await waitFor(() => {
      expect(rows()).toHaveLength(3);
    });
    expect(screen.getByRole('textbox', { name: 'YouTube link' })).toHaveValue('');
  });

  it('sends a typed title, says why a link is refused, and clears the form', async () => {
    const user = userEvent.setup();
    failAdd = 'VIDEO_LINK';
    renderPanel();
    await screen.findByText('Sign up');
    await user.type(screen.getByRole('textbox', { name: 'YouTube link' }), 'https://vimeo.com/1');
    await user.type(screen.getByRole('textbox', { name: 'Title' }), 'My video');
    await user.click(screen.getByRole('button', { name: 'Add video' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Paste a YouTube video link');
    expect(sent[0]?.variables['input']).toMatchObject({ title: 'My video' });
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByRole('textbox', { name: 'YouTube link' })).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('hides, renames, changes the language and deletes a video', async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText('Sign up');
    const first = rows()[0] as HTMLElement;
    await user.click(
      within(first).getByRole('button', { name: 'Shown on About us. Click to hide' }),
    );
    await waitFor(() => {
      expect(sent.at(-1)?.variables['input']).toEqual({ id: 1, visible: false });
    });
    expect(
      await within(rows()[0] as HTMLElement).findByRole('button', {
        name: 'Hidden. Click to show on About us',
      }),
    ).toBeVisible();

    await user.selectOptions(
      within(rows()[0] as HTMLElement).getByRole('combobox', { name: 'Who sees it: Sign up' }),
      'EN',
    );
    await waitFor(() => {
      expect(sent.at(-1)?.variables['input']).toEqual({ id: 1, language: 'EN' });
    });

    await user.click(
      within(rows()[0] as HTMLElement).getByRole('button', { name: 'Change title' }),
    );
    const box = within(rows()[0] as HTMLElement).getByRole('textbox', { name: 'Title' });
    await user.clear(box);
    await user.type(box, 'Start here{Enter}');
    await waitFor(() => {
      expect(sent.at(-1)?.variables['input']).toEqual({ id: 1, title: 'Start here' });
    });
    expect(await screen.findByText('Start here')).toBeVisible();
    // Cancel keeps the title; an empty title is not sent.
    await user.click(
      within(rows()[0] as HTMLElement).getByRole('button', { name: 'Change title' }),
    );
    await user.click(within(rows()[0] as HTMLElement).getByRole('button', { name: 'Cancel' }));
    await user.click(
      within(rows()[0] as HTMLElement).getByRole('button', { name: 'Change title' }),
    );
    await user.clear(within(rows()[0] as HTMLElement).getByRole('textbox', { name: 'Title' }));
    await user.click(within(rows()[0] as HTMLElement).getByRole('button', { name: 'Save title' }));
    expect(sent.filter((s) => s.operation === 'update')).toHaveLength(3);

    expect(
      within(rows()[1] as HTMLElement).getByRole('link', { name: 'Open on YouTube' }),
    ).toHaveAttribute('href', 'https://www.youtube.com/watch?v=vvvvvvvvvv2');
    await user.click(
      within(rows()[1] as HTMLElement).getByRole('button', { name: 'Delete video' }),
    );
    expect(await screen.findByText('Deleted “Find jobs”.')).toBeVisible();
    await waitFor(() => {
      expect(rows()).toHaveLength(1);
    });
  });

  it('changes the order by drag and drop and with the arrow keys on the handle', async () => {
    renderPanel();
    await screen.findByText('Sign up');
    fireEvent.dragStart(rows()[0] as HTMLElement);
    fireEvent.dragOver(rows()[1] as HTMLElement);
    fireEvent.drop(rows()[1] as HTMLElement);
    await waitFor(() => {
      expect(sent.at(-1)).toEqual({ operation: 'order', variables: { ids: [2, 1] } });
    });
    await waitFor(() => {
      expect(within(rows()[0] as HTMLElement).getByText('Find jobs')).toBeVisible();
    });
    const handle = within(rows()[1] as HTMLElement).getByRole('button', {
      name: 'Drag to change the order',
    });
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    await waitFor(() => {
      expect(sent.at(-1)?.variables).toEqual({ ids: [1, 2] });
    });
    const count = sent.length;
    // Past the ends, other keys, and dropping on itself send nothing.
    await waitFor(() => {
      expect(within(rows()[0] as HTMLElement).getByText('Sign up')).toBeVisible();
    });
    fireEvent.keyDown(
      within(rows()[0] as HTMLElement).getByRole('button', { name: 'Drag to change the order' }),
      { key: 'ArrowUp' },
    );
    fireEvent.keyDown(
      within(rows()[0] as HTMLElement).getByRole('button', { name: 'Drag to change the order' }),
      { key: 'Enter' },
    );
    fireEvent.drop(rows()[0] as HTMLElement);
    fireEvent.dragStart(rows()[0] as HTMLElement);
    fireEvent.drop(rows()[0] as HTMLElement);
    expect(sent).toHaveLength(count);
  });

  it('says when there is no video yet, in German too', async () => {
    videos = [];
    renderPanel('de');
    expect(await screen.findByText(/Noch keine Videos/)).toBeVisible();
  });

  it('shows a loading error', async () => {
    server.use(
      api.query('AdminVideoGuides', () => HttpResponse.json({ errors: [{ message: 'boom' }] })),
    );
    renderPanel();
    expect(await screen.findByRole('alert')).toBeVisible();
  });
});
