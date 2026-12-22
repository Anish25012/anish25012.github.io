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
