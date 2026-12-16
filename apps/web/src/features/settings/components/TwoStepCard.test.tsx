import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { renderWithData } from '../../profile/test/render';
import { api, server } from '../../profile/test/server';
import { TwoStepCard } from './TwoStepCard';

const CODES = Array.from({ length: 10 }, (_, i) => `abcd-000${String(i)}`);

function fakeApi(start: { on: boolean }) {
  const state = { ...start, sent: [] as string[] };
  const wrong = (): Response =>
    HttpResponse.json({
      data: null,
      errors: [{ message: 'Wrong code', extensions: { apiCode: 'CODE_WRONG' } }],
    });
  server.use(
    api.query('TwoStepStatus', () =>
      HttpResponse.json({
        data: {
          twoStepStatus: {
            on: state.on,
            since: state.on ? '2026-12-16T10:00:00.000Z' : null,
            backupLeft: state.on ? 9 : 0,
          },
        },
      }),
    ),
    api.mutation('StartTwoStep', () =>
      HttpResponse.json({
        data: {
          startTwoStep: {
            secret: 'JBSWY3DPEHPK3PXP',
            link: 'otpauth://totp/x',
            qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
          },
        },
      }),
    ),
    api.mutation('ConfirmTwoStep', ({ variables }) => {
      state.sent.push(variables['code'] as string);
      if (variables['code'] !== '123456') return wrong();
      state.on = true;
      return HttpResponse.json({ data: { confirmTwoStep: CODES } });
    }),
    api.mutation('StopTwoStep', ({ variables }) => {
      if (variables['code'] !== '654321') return wrong();
      state.on = false;
      return HttpResponse.json({ data: { stopTwoStep: true } });
    }),
  );
  return state;
}

const section = () => screen.getByRole('region', { name: '2-step login' });

describe('2-step login in Settings › Account', () => {
  it('turns on with a QR code and the first code, then shows the backup codes once', async () => {
    const user = userEvent.setup();
    const write = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: write },
      configurable: true,
    });
    const blob = vi.fn(() => 'blob:codes');
    URL.createObjectURL = blob;
    URL.revokeObjectURL = vi.fn();
    const state = fakeApi({ on: false });
    renderWithData(<TwoStepCard />);
    expect(await screen.findByText('Off: your password is enough to log in.')).toBeVisible();
    await user.click(within(section()).getByRole('button', { name: 'Turn on' }));

    const qr = await screen.findByRole('img', { name: /Scan this QR code/ });
    expect(qr.getAttribute('src')).toMatch(/^data:image\/svg\+xml;utf8,/);
    expect(screen.getByText('JBSWY3DPEHPK3PXP')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Copy key' }));
    expect(write).toHaveBeenCalledWith('JBSWY3DPEHPK3PXP');
    expect(await screen.findByText('Copied')).toBeVisible();

    const boxes = screen.getAllByRole('textbox', { name: /^Code \d$/ });
    await user.click(boxes[0]!);
    await user.paste('111111');
    await user.click(screen.getByRole('button', { name: 'Turn on 2-step login' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That code is not right');
    await user.click(boxes[0]!);
    await user.paste('123456');
    await user.click(screen.getByRole('button', { name: 'Turn on 2-step login' }));

    expect(await screen.findByText('Your backup codes')).toBeVisible();
    expect(screen.getByText('abcd-0009')).toBeVisible();
    expect(state.sent).toEqual(['111111', '123456']);
    await user.click(screen.getByRole('button', { name: 'Copy codes' }));
    expect(write).toHaveBeenLastCalledWith(CODES.join('\n'));
    await user.click(screen.getByRole('button', { name: 'Download' }));
    expect(blob).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByText('Your backup codes')).not.toBeInTheDocument();
    expect(await screen.findByText(/On since .*9 backup codes left/)).toBeVisible();
  });

  it('cancels the set-up', async () => {
    const user = userEvent.setup();
    fakeApi({ on: false });
    renderWithData(<TwoStepCard />);
    await user.click(await screen.findByRole('button', { name: 'Turn on' }));
    await screen.findByText('JBSWY3DPEHPK3PXP');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('JBSWY3DPEHPK3PXP')).not.toBeInTheDocument();
  });

  it('turns off only with a code', async () => {
    const user = userEvent.setup();
    fakeApi({ on: true });
    renderWithData(<TwoStepCard />);
    await user.click(await screen.findByRole('button', { name: 'Turn off' }));
    const box = screen.getByLabelText(/Type a code from your app/);
    await user.type(box, '000000');
    await user.click(within(section()).getByRole('button', { name: 'Turn off' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That code is not right');
    await user.clear(box);
    await user.type(box, '654321');
    await user.click(within(section()).getByRole('button', { name: 'Turn off' }));
    await waitFor(() => {
      expect(screen.getByText('Off: your password is enough to log in.')).toBeVisible();
    });
  });
});
