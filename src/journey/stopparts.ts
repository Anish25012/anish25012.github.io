export function setArrive(el: HTMLElement, amount: number): void {
  const progress = Number.isNaN(amount) ? 0 : Math.min(1, Math.max(0, amount));
  // (Only when it changes: each write restyles everything inside, paintings included.)
  if (el.style.getPropertyValue('--arrive') !== String(progress)) el.style.setProperty('--arrive', String(progress));
}
