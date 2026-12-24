// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { fitPage, mountBook, type Book } from './book';

let book: Book;

/** Out of reach: hidden from assistive technology, and everything in it that could be
    followed, pressed or typed in is inert (book.ts, reach()). */
const outOfReach = (spread: Element) => spread.getAttribute('aria-hidden') === 'true'
  && [...spread.querySelectorAll('a, input, button')].every(node => node.closest('[inert]') && spread.contains(node.closest('[inert]')));
const withinReach = (spread: Element) => !spread.hasAttribute('aria-hidden') && !spread.querySelector('[inert]') && !spread.hasAttribute('inert');

afterEach(() => {
  book?.destroy();
  document.body.replaceChildren();
  document.documentElement.removeAttribute('data-stops');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup(stops = true, reduced = false, slide = false) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(max-width: 700px)' ? slide : reduced,
  }));
  document.documentElement.toggleAttribute('data-stops', stops);
  const el = document.createElement('div');
  el.innerHTML = `
    <div class="book__pages">
      ${[1, 2, 3].map(n => `
        <section data-book-spread data-story-panel>
          <div class="book__painting" id="art-${n}"><span data-story-panel>Lake ${n}</span></div>
          <div class="book__copy" data-story-panel>
            <a id="link-${n}" href="#art-${n}">View painting</a>
            <input>
          </div>
        </section>`).join('')}
    </div>
    <span data-book-corner="prev"></span><span data-book-corner="next"></span>
    <button data-book-prev>Previous</button><button data-book-next>Next</button>
    <span data-book-count></span>`;
  document.body.append(el);
  const pages = el.querySelector<HTMLElement>('.book__pages')!;
  const spreads = [...pages.querySelectorAll<HTMLElement>('[data-book-spread]')];
  const prev = el.querySelector<HTMLButtonElement>('[data-book-prev]')!;
  const next = el.querySelector<HTMLButtonElement>('[data-book-next]')!;
  const corner = (side: 'prev' | 'next') => el.querySelector<HTMLElement>(`[data-book-corner="${side}"]`)!;
  const onChange = vi.fn();
  book = mountBook(el, { onChange });

  function expectPage(index: number) {
    expect(book.index).toBe(index);
    expect(spreads.filter(s => s.hasAttribute('data-active'))).toEqual([spreads[index]]);
    // Only the page being read is within reach, from the moment it is turned to.
    expect(spreads.filter(outOfReach)).toEqual(!stops ? [] : spreads.filter((_, i) => i !== index));
    expect(spreads.filter(withinReach)).toEqual(!stops ? spreads : [spreads[index]]);
    // (Never the whole page: that restyles every shape of its painting.)
    expect(spreads.some(s => s.hasAttribute('inert'))).toBe(false);
    expect(el.querySelector('[data-book-count]')!.textContent).toBe(`Page ${index + 1} of 3`);
    expect(prev.disabled).toBe(index === 0);
    expect(next.disabled).toBe(index === 2);
  }

  return { el, pages, spreads, prev, next, corner, onChange, expectPage };
}

it('clamps jumps, reports successful steps and notifies only on a change of spread', () => {
  const { expectPage, onChange } = setup();
  expect(book.count).toBe(3);
  expectPage(0);
  expect(book.prev()).toBe(false);
  expect(book.next()).toBe(true);
  expectPage(1);
  expect(book.go(10)).toBeUndefined();
  expectPage(2);
  expect(book.next()).toBe(false);
  book.go(2);
  expect(book.prev()).toBe(true);
  expectPage(1);
  book.go(-1);
  expectPage(0);
  expect(onChange.mock.calls).toEqual([[1, 3], [2, 3], [1, 3], [0, 3]]);
});

function arrow(target: Element, key: string) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

it('handles arrows inside the book, leaves inputs alone and moves focus off a disabled button', () => {
  const { spreads, prev, next, expectPage } = setup();
  expect(arrow(document.body, 'ArrowRight')).toBe(false);
  expect(arrow(spreads[0].querySelector('input')!, 'ArrowRight')).toBe(false);
  expectPage(0);
  const link = spreads[0].querySelector('a')!;
  link.focus();
  expect(arrow(link, 'ArrowRight')).toBe(true);
  expectPage(1);
  expect(document.activeElement).toBe(next);
  next.click();
  expectPage(2);
  expect(document.activeElement).toBe(prev);
  prev.click();
  expectPage(1);
  expect(arrow(prev, 'ArrowLeft')).toBe(true);
  expectPage(0);
});

it('turns from either corner and leaves page links alone', () => {
  const { spreads, corner, expectPage } = setup();
  corner('next').click();
  expectPage(1);
  spreads[1].querySelector('a')!.click();
  expectPage(1);
  corner('prev').click();
  expectPage(0);
});

function swipe(target: HTMLElement, dx: number, dy: number) {
  const start = new Event('touchstart', { bubbles: true });
  const end = new Event('touchend', { bubbles: true });
  Object.defineProperty(start, 'touches', { value: [{ clientX: 150, clientY: 200 }] });
  Object.defineProperty(end, 'changedTouches', { value: [{ clientX: 150 + dx, clientY: 200 + dy }] });
  target.dispatchEvent(start);
  target.dispatchEvent(end);
}

it('turns on horizontal touch swipes in either direction but allows vertical scrolling', () => {
  const { spreads, expectPage } = setup();
  swipe(spreads[0], -85, 8);
  expectPage(1);
  swipe(spreads[1], -60, 125);
  expectPage(1);
  swipe(spreads[1], 85, -8);
  expectPage(0);
});

it('keeps the turning faces decorative and strips duplicate identifiers and state at every depth', () => {
  const { pages, spreads } = setup();
  spreads[0].querySelector('a')!.setAttribute('data-active', '');
  book.next();
  const faces = pages.querySelectorAll('[data-book-clone]');
  expect(faces).toHaveLength(2);
  expect(faces[0].textContent).toContain('View painting');
  expect(faces[1].textContent).toContain('Lake 2');
  for (const face of faces) {
    expect(face.getAttribute('aria-hidden')).toBe('true');
    expect(face.hasAttribute('inert')).toBe(true);
    const forbidden = '[id], [data-active], [data-story-panel]';
    expect(face.matches(forbidden)).toBe(false);
    expect(face.querySelector(forbidden)).toBeNull();
  }
  expect(spreads[0].querySelector('#link-1[data-active]')).not.toBeNull();
  vi.advanceTimersByTime(700);
  expect(pages.querySelector('[data-book-clone], [data-departing], [data-arriving]')).toBeNull();
});

function drag(corner: HTMLElement, dx: number) {
  const send = (type: string, clientX: number) => corner.dispatchEvent(new PointerEvent(type, {
    bubbles: true, pointerId: 1, isPrimary: true, clientX,
  }));
  send('pointerdown', 400);
  send('pointermove', 400 + dx);
  return () => send('pointerup', 400 + dx);
}

it('commits a drag past the spine once and snaps back after a shorter drag', () => {
  const { pages, corner, expectPage } = setup();
  pages.getBoundingClientRect = () => new DOMRect(0, 0, 400, 300);
  const next = corner('next');
  const release = drag(next, -250);
  expect(pages.querySelector('.book__leaf')).not.toBeNull();
  release();
  next.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  expectPage(1);
  vi.advanceTimersByTime(700);
  const releaseShort = drag(next, -100);
  expect(pages.querySelector('.book__leaf')).not.toBeNull();
  releaseShort();
  vi.advanceTimersByTime(700);
  expect(pages.querySelector('.book__leaf:not([data-book-prepared])')).toBeNull();
  expectPage(1);
});

it('clamps the opening amount and marks only a fully open book as open', () => {
  const { el } = setup();
  for (const [value, expected] of [[-1, '0'], [0.4, '0.4'], [1, '1'], [2, '1']] as const) {
    book.setOpen(value);
    expect(el.style.getPropertyValue('--book-open')).toBe(expected);
    expect(el.hasAttribute('data-open')).toBe(expected === '1');
  }
});

it('skips partial opening and folding leaves for reduced motion', () => {
  const { el, expectPage } = setup(true, true);
  book.setOpen(0.4);
  expect(el.style.getPropertyValue('--book-open')).toBe('1');
  book.next();
  expectPage(1);
  expect(el.querySelector('[data-book-clone]')).toBeNull();
  vi.advanceTimersByTime(300);
  expect(el.querySelector('[data-departing]')).toBeNull();
});

it('keeps all spreads readable in document flow and ignores the opening amount', () => {
  const { el, spreads, expectPage } = setup(false);
  expectPage(0);
  book.setOpen(0.4);
  book.setOpen(1);
  expect(el.style.getPropertyValue('--book-open')).toBe('');
  expect(el.hasAttribute('data-open')).toBe(false);
  expect(arrow(spreads[0], 'ArrowRight')).toBe(false);
  spreads[1].scrollIntoView = vi.fn();
  book.next();
  expectPage(1);
  expect(spreads[1].scrollIntoView).toHaveBeenCalledOnce();
  expect(el.querySelector('[data-book-clone]')).toBeNull();
});

it('cancels a pending turn and disconnects input on destroy', () => {
  const { el, next, spreads, corner, onChange } = setup();
  book.next();
  book.destroy();
  expect(arrow(next, 'ArrowRight')).toBe(false);
  next.click();
  corner('prev').click();
  swipe(spreads[1], -90, 0);
  expect(book.index).toBe(1);
  expect(onChange).toHaveBeenCalledOnce();
  expect(el.querySelector('[data-book-clone], [data-book-spread][data-active], [inert]')).toBeNull();
  expect(el.hasAttribute('data-open')).toBe(false);
  expect(el.style.getPropertyValue('--book-open')).toBe('');
});

it('reuses a prepared leaf and clears both neighbours on destroy', () => {
  const { pages, spreads } = setup();
  vi.advanceTimersByTime(200);
  const leaf = pages.querySelector('[data-book-prepared]');
  expect(leaf).not.toBeNull();
  expect(spreads[1].matches('[data-nearby]') && outOfReach(spreads[1])).toBe(true);
  book.next();
  expect(pages.querySelector('.book__leaf:not([data-book-prepared])')).toBe(leaf);
  expect(pages.querySelector('[data-nearby]')).toBeNull();
  vi.advanceTimersByTime(900);
  // (One neighbour per idle step, the first a moment after the landing.)
  vi.advanceTimersByTime(700);
  expect(pages.querySelectorAll('[data-book-prepared]')).toHaveLength(2);
  expect([...pages.querySelectorAll('[data-nearby]')].filter(outOfReach)).toHaveLength(2);
  book.destroy();
  vi.advanceTimersByTime(300);
  expect(pages.querySelector('[data-book-clone], [data-nearby]')).toBeNull();
});

it('holds a page\'s paintings still from the moment it is made ready until it has landed', () => {
  const { pages, spreads } = setup();
  vi.advanceTimersByTime(200);
  // Made ready in a free moment: primed (book.css keeps its paintings' moving parts in
  // place but paused), and drawn ahead with its leaf.
  expect(spreads[1].matches('[data-nearby][data-primed]')).toBe(true);
  expect(spreads[0].hasAttribute('data-primed')).toBe(false);
  book.next();
  // Turning: the page turned to is the current one, and still holds still.
  expect(spreads[1].matches('[data-active][data-arriving][data-primed]')).toBe(true);
  expect(pages.querySelectorAll('[data-primed]')).toHaveLength(1);
  vi.advanceTimersByTime(640);
  expect(spreads[1].hasAttribute('data-primed')).toBe(true);
  vi.advanceTimersByTime(60);
  // Landed: its paintings move.
  expect(spreads[1].matches('[data-active]:not([data-primed], [data-arriving])')).toBe(true);
  // The pages either side are made ready in turn, once the page's heading has been
  // written (not at the landing itself).
  vi.advanceTimersByTime(350);
  expect(pages.querySelector('[data-primed], [data-book-prepared]')).toBeNull();
  vi.advanceTimersByTime(650);
  expect([...pages.querySelectorAll('[data-primed]')]).toEqual([spreads[0], spreads[2]]);
  book.destroy();
  expect(pages.querySelector('[data-primed]')).toBeNull();
});

it('holds a page still through a turn it was not made ready for, and lets go if the turn is cut short', () => {
  const { pages, spreads } = setup();
  // (Turned at once, before any free moment.)
  book.next();
  expect(spreads[1].matches('[data-active][data-primed]')).toBe(true);
  book.next();
  // The first turn is finished on the spot: only the page now being turned to holds still.
  expect(spreads[1].hasAttribute('data-primed')).toBe(false);
  expect(spreads[2].matches('[data-active][data-primed]')).toBe(true);
  vi.advanceTimersByTime(700);
  expect(pages.querySelector('[data-primed]')).toBeNull();
});

it('redirects focus during a fold and leaves only the new page within reach', () => {
  const { spreads, next, expectPage } = setup();
  book.next();
  expect(outOfReach(spreads[0])).toBe(true);
  spreads[0].querySelector('input')!.focus();
  expect(document.activeElement).toBe(next);
  vi.advanceTimersByTime(700);
  expectPage(1);
  expect(outOfReach(spreads[0])).toBe(true);
  expect(withinReach(spreads[1])).toBe(true);
});

it.each([[true, false], [false, true]])('skips preparation with reduced=%s slide=%s', (reduced, slide) => {
  const { pages } = setup(true, reduced, slide);
  vi.advanceTimersByTime(300);
  // (No leaves to copy for a slide or a fade; the neighbours are still laid out, hidden
  // and inert, so that their text can be fitted to the page.)
  expect(pages.querySelector('[data-book-clone]')).toBeNull();
  expect([...pages.querySelectorAll('[data-nearby]')].every(outOfReach)).toBe(true);
});

it('remakes a prepared leaf after a page changes, once the page is quiet', async () => {
  const { pages, spreads } = setup();
  vi.advanceTimersByTime(200);
  const leaf = pages.querySelector('[data-book-prepared]');
  expect(leaf).not.toBeNull();
  spreads[1].querySelector('.book__painting')!.setAttribute('data-scene', 'next');
  await Promise.resolve(); // the observer reports in a microtask
  expect(pages.querySelector('[data-book-prepared]')).toBeNull();
  vi.advanceTimersByTime(900);
  const again = pages.querySelector('[data-book-prepared]');
  expect(again).not.toBeNull();
  expect(again).not.toBe(leaf);
  expect(again!.querySelector('[data-scene="next"]')).not.toBeNull();
});

it('a departing page takes no clicks while it folds away', () => {
  const { spreads } = setup();
  book.next();
  const seen = vi.fn();
  spreads[0].addEventListener('click', seen);
  const click = new MouseEvent('click', { bubbles: true, cancelable: true });
  spreads[0].querySelector('input')!.dispatchEvent(click);
  expect(click.defaultPrevented).toBe(true);
  expect(seen).not.toHaveBeenCalled();
  expect(book.index).toBe(1);
});

/** A page whose text needs `needs` levels of tightening before it fits. */
function tallCopy(copy: HTMLElement, needs: number) {
  Object.defineProperty(copy, 'clientHeight', { configurable: true, get: () => 100 });
  Object.defineProperty(copy, 'scrollHeight', {
    configurable: true,
    get: () => (Number(copy.dataset.fit ?? 0) >= needs ? 100 : 130),
  });
}

it.each([[0, undefined], [1, '1'], [3, '3'], [9, '5']])('fits a page that needs %s steps of tightening', (needs, level) => {
  const spread = document.createElement('section');
  spread.innerHTML = '<div class="book__copy" data-fit="2"></div>';
  const copy = spread.querySelector<HTMLElement>('.book__copy')!;
  tallCopy(copy, needs);
  spread.setAttribute('data-tightest', '');
  fitPage(spread);
  expect(copy.dataset.fit).toBe(level);
  // (The last level is also said on the page itself, for a phone's layout: book.css.)
  expect(spread.hasAttribute('data-tightest')).toBe(level === '5');
});

it('fits the pages while idle without throwing the prepared leaves away', async () => {
  const { pages, spreads } = setup();
  for (const spread of spreads) tallCopy(spread.querySelector<HTMLElement>('.book__copy')!, 2);
  vi.advanceTimersByTime(200);
  expect(spreads[0].querySelector('.book__copy')!.getAttribute('data-fit')).toBe('2');
  expect(spreads[1].querySelector('.book__copy')!.getAttribute('data-fit')).toBe('2');
  const leaf = pages.querySelector('[data-book-prepared]');
  expect(leaf).not.toBeNull();
  // (The fit changed attributes inside the pages: that must not count as a changed page.)
  await Promise.resolve();
  vi.advanceTimersByTime(900);
  expect(pages.querySelector('[data-book-prepared]')).toBe(leaf);
});

it('makes the pages either side ready only once the book lies open, whatever else happens meanwhile', async () => {
  const { pages } = setup();
  book.setOpen(0);
  vi.advanceTimersByTime(900);
  expect(pages.querySelector('[data-book-prepared], [data-nearby]')).toBeNull();
  // The cover is lifting, and the fonts arrive (book.ts then fits the pages again).
  book.setOpen(0.4);
  await document.fonts?.ready;
  await Promise.resolve();
  vi.advanceTimersByTime(900);
  expect(pages.querySelector('[data-book-prepared], [data-nearby]')).toBeNull();
  book.setOpen(1);
  vi.advanceTimersByTime(300);
  expect(pages.querySelector('[data-book-prepared]')).not.toBeNull();
});

it('fits the page the book opens at as the cover lifts', () => {
  const { spreads } = setup();
  book.setOpen(0);
  const copy = spreads[0].querySelector<HTMLElement>('.book__copy')!;
  tallCopy(copy, 3);
  expect(copy.hasAttribute('data-fit')).toBe(false);
  book.setOpen(0.1);
  expect(copy.getAttribute('data-fit')).toBe('3');
});

it('fits a page turned to before it could be prepared', () => {
  const { spreads, next } = setup();
  for (const spread of spreads) tallCopy(spread.querySelector<HTMLElement>('.book__copy')!, 1);
  next.click();
  expect(spreads[1].querySelector('.book__copy')!.getAttribute('data-fit')).toBe('1');
});

it('makes a hidden page\'s painting inert only when it holds something to reach', () => {
  const { spreads } = setup();
  // A picture: left alone (switching inert on it restyles thousands of shapes).
  expect(spreads[1].querySelector('.book__painting')!.hasAttribute('inert')).toBe(false);
  expect(spreads[1].querySelector('.book__copy')!.hasAttribute('inert')).toBe(true);
  // A demo, with a control in it: out of reach like the text.
  spreads[0].querySelector('.book__painting')!.append(document.createElement('button'));
  book.next();
  expect(spreads[0].querySelector('.book__painting')!.hasAttribute('inert')).toBe(true);
  book.prev();
  expect(spreads[0].querySelector('[inert]')).toBeNull();
});

it('says on the book when it is at its first or last page, for the corners', () => {
  const { el } = setup();
  expect([el.hasAttribute('data-first'), el.hasAttribute('data-last')]).toEqual([true, false]);
  book.go(2);
  expect([el.hasAttribute('data-first'), el.hasAttribute('data-last')]).toEqual([false, true]);
  book.destroy();
  expect(el.matches('[data-first], [data-last]')).toBe(false);
});

it('fits the pages again when the fonts arrive in the middle of a turn', async () => {
  let loaded = () => {};
  Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: new Promise<void>((r) => { loaded = r; }) } });
  try {
    const { spreads, next } = setup();
    const copies = spreads.map(spread => spread.querySelector<HTMLElement>('.book__copy')!);
    // In the stand-in font every page fits as it is.
    for (const copy of copies) tallCopy(copy, 0);
    vi.advanceTimersByTime(200);
    expect(copies[1].hasAttribute('data-fit')).toBe(false);
    next.click();
    // The page's own, wider type arrives while the page is turning.
    for (const copy of copies) tallCopy(copy, 2);
    loaded();
    await Promise.resolve();
    await Promise.resolve();
    // The turn ends, and in the next free moment the page now being read is fitted again.
    vi.advanceTimersByTime(700);
    vi.advanceTimersByTime(300);
    expect(copies[1].getAttribute('data-fit')).toBe('2');
  } finally {
    Reflect.deleteProperty(document, 'fonts');
  }
});
