import { fireEvent, screen } from '@testing-library/react-native';

/** Opens the menu button called `title` and picks `option` in its sheet. */
export async function pickFromMenu(title: string, option: string) {
  await fireEvent.press(screen.getByRole('button', { name: new RegExp(`^${title}: `) }));
  // The sheet comes last on the screen, so its row is the last button with that name.
  const rows = screen.getAllByRole('button', { name: option });
  await fireEvent.press(rows[rows.length - 1]!);
}
