import { beforeEach, describe, expect, it } from 'vitest';
import { forgetMoves, visitorMoved } from './moved';

beforeEach(forgetMoves);

describe('visitorMoved', () => {
  it('is false until the visitor moves the page by hand', () => {
    expect(visitorMoved()).toBe(false);
  });

  it('counts the wheel, a finger and the scrolling keys', () => {
    const hands: Event[] = [
      new WheelEvent('wheel', { deltaY: 120, bubbles: true }),
      new Event('touchmove', { bubbles: true }),
      ...['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].map((key) => new KeyboardEvent('keydown', { key, bubbles: true })),
    ];
    for (const event of hands) {
      forgetMoves();
      document.body.dispatchEvent(event);
      expect(visitorMoved(), `${event.type} ${(event as KeyboardEvent).key ?? ''}`).toBe(true);
    }
  });

  it('does not count keys that do not scroll, or a pinch on the wheel', () => {
    for (const key of ['Tab', 'Shift', 'Enter', 'a', 'Escape']) document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    document.body.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, ctrlKey: true, bubbles: true }));
    expect(visitorMoved()).toBe(false);
  });

  it('does not count a scroll the page made itself', () => {
    window.dispatchEvent(new Event('scroll'));
    expect(visitorMoved()).toBe(false);
  });

  it('starts again when the address names a new place', () => {
    document.body.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true }));
    expect(visitorMoved()).toBe(true);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(visitorMoved()).toBe(false);
  });

  it('is seen even when a listener on the way stops the event', () => {
    const stop = (e: Event) => e.stopPropagation();
    document.body.addEventListener('wheel', stop);
    document.body.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true }));
    document.body.removeEventListener('wheel', stop);
    expect(visitorMoved()).toBe(true);
  });
});
