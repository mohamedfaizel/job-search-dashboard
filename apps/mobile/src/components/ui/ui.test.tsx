import { fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { renderApp } from '../../test/render';
import { MenuPicker } from './MenuPicker';
import { PdfPreview } from './PdfPreview';
import { Sheet } from './Sheet';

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
