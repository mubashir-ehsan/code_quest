/* CrazyGames SDK adapter — only calls documented methods, and is a no-op when unavailable. */
interface CrazySDK {
  init?: () => void;
  game?: {
    loadingComplete?: () => void;
    gameplayStart?: () => void;
    gameplayStop?: () => void;
    happyTime?: () => void;
  };
}

function sdk(): CrazySDK | undefined {
  const w = window as unknown as { CrazyGames?: { SDK?: CrazySDK } };
  return w.CrazyGames?.SDK;
}

export function initCrazyGames(): void {
  try {
    const s = sdk();
    s?.init?.();
    s?.game?.loadingComplete?.();
  } catch (err) {
    console.warn('CrazyGames SDK init skipped', err);
  }
}

export function gameplayStart(): void {
  try { sdk()?.game?.gameplayStart?.(); } catch { /* no-op */ }
}

export function gameplayStop(): void {
  try { sdk()?.game?.gameplayStop?.(); } catch { /* no-op */ }
}

export function happyTime(): void {
  try { sdk()?.game?.happyTime?.(); } catch { /* no-op */ }
}
