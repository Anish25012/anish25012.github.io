/** CONTRACT (stub; the full version is built in codex/ema): drives the skills plaques' and contact slips' entrance. */
export function setArrive(el: HTMLElement, amount: number): void {
  const k = Number.isNaN(amount) ? 0 : Math.min(1, Math.max(0, amount));
  el.style.setProperty('--arrive', String(k));
}
