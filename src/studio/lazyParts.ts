/** Large parts that only the camera animation needs, loaded apart from the studio itself. */
const loadVideoEncoder = () => import('mediabunny');
const loadGemini = () => import('@google/genai');

/**
 * Their files carry a hash in the name and are gone once a newer version of the page has been
 * published. Fetched ahead, a page that stays open for hours can still record.
 */
export function prepareLazyParts(): void {
  for (const load of [loadVideoEncoder, loadGemini]) {
    load().catch(() => {
      // Tried again, and reported, when it is needed.
    });
  }
}

async function orExplain<T>(load: () => Promise<T>, what: string): Promise<T> {
  try {
    return await load();
  } catch {
    throw new Error(
      `${what}を読み込めませんでした。ページが新しくなったか、通信が切れています。再読み込みしてからもう一度お試しください（カメラルートは保存されています）。`,
    );
  }
}

export const videoEncoder = () => orExplain(loadVideoEncoder, '録画の機能');
export const gemini = () => orExplain(loadGemini, 'Geminiの機能');
