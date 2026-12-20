export function setArrive(el: HTMLElement, amount: number): void {
  const progress = Number.isNaN(amount) ? 0 : Math.min(1, Math.max(0, amount));
  el.style.setProperty('--arrive', String(progress));
}
