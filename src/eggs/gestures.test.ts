import { describe, expect, it } from 'vitest';
import { createHold, createSakuraMatcher } from './gestures';

describe('sakura', () => {
  it('accepts mixed case and restarts on a fresh s', () => {
    const match = createSakuraMatcher();
    expect([...('sakSak'), 'Shift', ...'URA'].filter(match)).toEqual(['A']);
    expect([...'sakurasakura'].filter(match)).toHaveLength(2);
  });

  it('requires consecutive letters', () => {
    const match = createSakuraMatcher();
    expect([...'sa kura', ...'sak', 'Backspace', ...'ura'].some(match)).toBe(false);
  });
});

describe('long press', () => {
  it('allows 10px of jitter and waits the full 600ms', () => {
    const hold = createHold(50, 50, 100);
    expect(hold.move(56, 58)).toBe(true);
    expect(hold.ready(699)).toBe(false);
    expect(hold.ready(700)).toBe(true);
  });

  it('cancels a drag even if it returns to the start', () => {
    const hold = createHold(0, 0, 0);
    expect(hold.move(5, 5)).toBe(true);
    expect(hold.move(8, 8)).toBe(false);
    expect(hold.move(0, 0)).toBe(false);
    expect(hold.ready(700)).toBe(false);
  });
});
