/**
 * Waits until every one of `waits` is over, however it ends, or for `limit` ms, whichever
 * comes first. It never rejects: a font that cannot be fetched (a font blocker, a dropped
 * connection) rejects its promise, and what waits on it must go ahead all the same.
 */
export function whenOver(waits: ReadonlyArray<PromiseLike<unknown> | undefined>, limit: number): Promise<void> {
  const all = Promise.all(waits.map((wait) => Promise.resolve(wait).then(() => undefined, () => undefined)));
  return new Promise((done) => {
    const timer = setTimeout(done, limit);
    void all.then(() => {
      clearTimeout(timer);
      done();
    });
  });
}
