import { fireEvent } from '@testing-library/react';

/** The text of an element's tip (<Tip>), read as a user sees it: by pointing at the element. */
export function tipOf(element: Element): string {
  fireEvent.mouseEnter(element);
  const ids = (element.getAttribute('aria-describedby') ?? '').split(' ');
  const tip = ids
    .map((id) => document.getElementById(id))
    .find((node) => node?.getAttribute('role') === 'tooltip');
  const text = tip?.textContent ?? '';
  fireEvent.mouseLeave(element);
  return text;
}

/** The elements matching `selector` whose tip matches `text`, in page order. */
export function withTip(
  container: ParentNode,
  selector: string,
  text: string | RegExp,
): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(selector)].filter((element) => {
    const tip = tipOf(element);
    return typeof text === 'string' ? tip === text : text.test(tip);
  });
}
