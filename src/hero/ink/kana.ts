/**
 * The katakana under the hand: hovering a sound (or tapping it on a phone) shows how it
 * reads beside it, and softly lights the letters of "Anish Joshi" it stands for, so a
 * visitor can see the column spells the name. Purely visual: screen readers get the
 * column's label ("Anish Joshi, in Japanese katakana") and the heading itself.
 */
export function mountKana(root: HTMLElement): void {
  const sounds = [...root.querySelectorAll<HTMLElement>('.hero__kana-sound')];
  if (!sounds.length) return;
  let lit: string | null = null;

  const light = (sound: string | null) => {
    if (sound === lit) return;
    lit = sound;
    for (const el of root.querySelectorAll<HTMLElement>('[data-sound]')) {
      el.classList.toggle('is-lit', sound !== null && el.dataset.sound === sound);
    }
  };

  for (const el of sounds) {
    el.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse' || e.pointerType === 'pen') light(el.dataset.sound ?? null);
    });
    el.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' || e.pointerType === 'pen') light(null);
    });
    // A tap shows the sound until the next tap elsewhere (or on it again).
    el.addEventListener('click', () => {
      const sound = el.dataset.sound ?? null;
      light(lit === sound ? null : sound);
    });
  }
  document.addEventListener('pointerdown', (e) => {
    if (lit !== null && !(e.target instanceof Element && e.target.closest('.hero__kana-sound'))) light(null);
  }, { passive: true });
}
