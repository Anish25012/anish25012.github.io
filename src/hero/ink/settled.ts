/**
 * Resolves once the name's ink show is over (html[data-ink] is done, or fade with reduced
 * motion), at once if there is none, and after `maxMs` whatever happens.
 */
export function inkSettled(maxMs = 9000): Promise<void> {
  const html = document.documentElement;
  const over = () => !['full', 'quick', 'playing'].includes(html.dataset.ink ?? '');
  if (over()) return Promise.resolve();
  return new Promise((done) => {
    const finish = () => { watch.disconnect(); window.clearTimeout(timer); done(); };
    const watch = new MutationObserver(() => { if (over()) finish(); });
    const timer = window.setTimeout(finish, maxMs);
    watch.observe(html, { attributes: true, attributeFilter: ['data-ink'] });
  });
}

/**
 * Resolves once the name is on its way to the screen: its fonts are in and the ink show
 * has started (or there is none), and after `maxMs` whatever happens. The megabytes of
 * 3D wait for this, so that on a slow connection they do not compete with the few
 * kilobytes the name needs.
 */
export function nameReady(maxMs = 4000): Promise<void> {
  const html = document.documentElement;
  const started = () => !['full', 'quick'].includes(html.dataset.ink ?? '');
  return new Promise((done) => {
    let watch: MutationObserver | undefined;
    // (Whichever comes first ends both: no observer or timer is left behind.)
    const finish = () => { watch?.disconnect(); window.clearTimeout(timer); done(); };
    const timer = window.setTimeout(finish, maxMs);
    const show = started() ? Promise.resolve() : new Promise<void>((begun) => {
      watch = new MutationObserver(() => { if (started()) begun(); });
      watch.observe(html, { attributes: true, attributeFilter: ['data-ink'] });
    });
    void Promise.all([show, document.fonts?.ready ?? Promise.resolve()]).then(finish, finish);
  });
}
