export function createSakuraMatcher() {
  const word = 'sakura';
  let matched = 0;
  return (key: string) => {
    if (key === 'Shift') return false;
    const letter = key.toLowerCase();
    matched = letter === word[matched] ? matched + 1 : letter === 's' ? 1 : 0;
    if (matched < word.length) return false;
    matched = 0;
    return true;
  };
}

export const holdMs = 600;

export function createHold(x: number, y: number, start: number) {
  let still = true;
  return {
    move(clientX: number, clientY: number) {
      still = still && Math.hypot(clientX - x, clientY - y) <= 10;
      return still;
    },
    ready(now: number) {
      return still && now - start >= holdMs;
    },
  };
}
