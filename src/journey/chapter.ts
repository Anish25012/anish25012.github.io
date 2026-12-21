function clamp(value: number): number {
  return Number.isNaN(value) ? 0 : Math.min(1, Math.max(0, value));
}

export function setChapter(el: HTMLElement, state: { in: number; out: number }): void {
  const entrance = clamp(state.in);
  const exit = clamp(state.out);
  if (el.style.getPropertyValue('--chapter-in') !== String(entrance)) el.style.setProperty('--chapter-in', String(entrance));
  if (el.style.getPropertyValue('--chapter-out') !== String(exit)) el.style.setProperty('--chapter-out', String(exit));
  el.toggleAttribute('data-shown', entrance > 0.01 && exit < 0.99);
}

const digits = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

export function japaneseNumeral(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 99) {
    throw new RangeError('Chapter numbers must be integers from 1 to 99.');
  }

  const tens = Math.floor(n / 10);
  if (tens === 0) return digits[n];
  return (tens === 1 ? '' : digits[tens]) + '十' + digits[n % 10];
}
