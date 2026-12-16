import { fireEvent, screen } from '@testing-library/react-native';
import { Text, View } from 'react-native';
import { renderApp } from '../../test/render';
import { TipButton, tipOffset } from '../people/ui';
import { MenuPicker } from './MenuPicker';
import { PdfPreview } from './PdfPreview';
import { Sheet } from './Sheet';

type MeasureCb = (x: number, y: number, width: number, height: number) => void;

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(() => Promise.resolve()) }));

afterEach(() => {
  jest.restoreAllMocks();
});

describe('MenuPicker', () => {
  it('shows where you are, its tip on a long press, and closes without a pick', async () => {
    const onChange = jest.fn();
    await renderApp(
      <MenuPicker
        title="Fruit"
        tip="Pick a fruit"
        value="pear"
        options={[
          { key: 'apple', label: 'Apple' },
          { key: 'pear', label: 'Pear', count: 3 },
        ]}
        onChange={onChange}
      />,
    );
    const button = screen.getByRole('button', { name: 'Fruit: Pear' });
    expect(screen.getByText('2 of 2')).toBeOnTheScreen();
    await fireEvent(button, 'longPress');
    expect(screen.getByText('Pick a fruit')).toBeOnTheScreen();
    await fireEvent.press(button);
    expect(screen.getByRole('button', { name: 'Pear', selected: true })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Close', hidden: true }));
    expect(screen.queryByRole('button', { name: 'Apple' })).toBeNull();
    await fireEvent.press(button);
    await fireEvent.press(screen.getByRole('button', { name: 'Apple' }));
    expect(onChange).toHaveBeenCalledWith('apple');
  });
});

describe('Sheet', () => {
  it('shows its content only while open', async () => {
    const onClose = jest.fn();
    await renderApp(
      <Sheet open title="Filters" onClose={onClose}>
        <Text>Inside</Text>
      </Sheet>,
    );
    expect(screen.getByRole('header', { name: 'Filters' })).toBeOnTheScreen();
    expect(screen.getByText('Inside')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Close', hidden: true }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('PdfPreview', () => {
  it('shows why the PDF could not be made', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 503 }));
    await renderApp(<PdfPreview url="http://api/x.pdf" name="x.pdf" version="1" title="X" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/PDF failed \(503\)/);
  });
});

describe('TipButton tooltip', () => {
  it('floats under the button, moved in from the screen edge, and closes again', async () => {
    const measure = jest
      .spyOn(
        View.prototype as unknown as { measureInWindow: (cb: MeasureCb) => void },
        'measureInWindow',
      )
      .mockImplementation((cb: MeasureCb) => {
        // A 44 px button at the right edge of a 390 px screen.
        cb(340, 100, 44, 44);
      });
    await renderApp(
      <TipButton label="Delete" tip="Deletes this job for good" onPress={jest.fn()} />,
    );
    const button = screen.getByRole('button', { name: 'Delete' });
    await fireEvent(button, 'longPress');
    const tip = screen.getByText('Deletes this job for good');
    expect(tip).toHaveStyle({ position: 'absolute' });
    expect(measure).toHaveBeenCalled();
    await fireEvent.press(tip);
    expect(screen.queryByText('Deletes this job for good')).toBeNull();
    await fireEvent(button, 'longPress');
    await fireEvent(button, 'longPress');
    expect(screen.queryByText('Deletes this job for good')).toBeNull();
  });

  it('keeps the tip inside the screen', () => {
    // Right edge: 390 - 8 - 260 = 122 from the left, so -218 from a button at 340.
    expect(tipOffset(340, 44, 260, 390)).toBe(-218);
    // Left edge: starts 8 px in.
    expect(tipOffset(0, 44, 260, 390)).toBe(8);
    // Room on both sides: centred.
    expect(tipOffset(173, 44, 100, 390)).toBe(-28);
  });
});
