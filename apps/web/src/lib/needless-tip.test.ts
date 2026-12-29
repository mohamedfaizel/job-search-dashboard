import { needlessTip } from './needless-tip';

function element(html: string): Element {
  const box = document.createElement('div');
  box.innerHTML = html;
  return box.firstElementChild as Element;
}

describe('needlessTip', () => {
  it('drops a tip that repeats the words on the element', () => {
    expect(needlessTip(element('<a>Tracker</a>'), 'Tracker')).toBe(true);
    expect(needlessTip(element('<button><svg></svg> Save search</button>'), 'Save search…')).toBe(
      true,
    );
  });

  it('drops the tip of a ✕ close button', () => {
    expect(
      needlessTip(element('<button><svg class="lucide lucide-x"></svg></button>'), 'Close'),
    ).toBe(true);
  });

  it('keeps a tip that says more, or names an icon', () => {
    expect(needlessTip(element('<button>Find jobs</button>'), 'Searches every job board')).toBe(
      false,
    );
    expect(
      needlessTip(element('<button><svg class="lucide lucide-trash"></svg></button>'), 'Delete'),
    ).toBe(false);
    expect(
      needlessTip(element('<button><svg class="lucide lucide-x"></svg> Clear</button>'), 'Close'),
    ).toBe(false);
  });
});
