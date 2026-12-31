/**
 * Puts imported models into the running 3D engine. The engine is the only one that knows what it
 * holds: it can be replaced while the page stays open (a live update of the preview does that),
 * and the new one starts without any imported model.
 */
export interface ModelHost {
  hasModel: (assetId: string) => boolean;
}

/** Resolves once the engine in use has the model; `load` reads it into the engine given. */
export async function loadIntoHost<H extends ModelHost>(
  assetId: string,
  currentHost: () => H | null,
  load: (host: H) => Promise<unknown>,
): Promise<void> {
  for (;;) {
    const host = currentHost();
    if (!host) throw new Error('3D画面の準備ができていません。少し待ってからもう一度お試しください。');
    if (host.hasModel(assetId)) return;
    try {
      await load(host);
    } catch (err) {
      if (currentHost() === host) throw err;
      continue; // failed because the engine went away
    }
    if (currentHost() === host) return;
  }
}
