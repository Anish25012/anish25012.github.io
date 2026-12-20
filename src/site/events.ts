/**
 * Site-wide events, so features can talk without importing each other
 * (for example an easter egg asking the 3D world for a petal storm).
 * All are dispatched on window.
 */
export interface SiteEvents {
  /** A short burst of blossom swirling through the whole page ("hanami"). */
  'aj:hanami': undefined;
  /** Switch the whole site to day or night, exactly as the toggles do. */
  'aj:set-mode': { mode: 'day' | 'night' };
  /** At night, gather the fireflies near a point (client px) into the 灯 character. */
  'aj:firefly-gather': { x: number; y: number };
  /** The visible mode changed ('split' only in the hero). */
  'aj:mode': { mode: 'day' | 'night' | 'split' };
}

export function emit<K extends keyof SiteEvents>(name: K, ...detail: SiteEvents[K] extends undefined ? [] : [SiteEvents[K]]): void {
  window.dispatchEvent(new CustomEvent(name, { detail: detail[0] }));
}

export function on<K extends keyof SiteEvents>(name: K, handler: (detail: SiteEvents[K]) => void): () => void {
  const listener = (e: Event) => handler((e as CustomEvent<SiteEvents[K]>).detail);
  window.addEventListener(name, listener);
  return () => window.removeEventListener(name, listener);
}
