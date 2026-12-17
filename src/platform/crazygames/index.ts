/* CrazyGames HTML5 SDK v3 adapter — documented methods only.
 * https://docs.crazygames.com/sdk/intro/
 * https://docs.crazygames.com/sdk/game/
 */
import { audio } from '../../audio/Audio';

let ready = false;
let loadingStopped = false;
const pending: Array<() => void> = [];

function sdk() {
  return (window as unknown as { CrazyGames?: { SDK?: any } }).CrazyGames?.SDK;
}

function usable(): boolean {
  const env = sdk()?.environment;
  return ready && (env === 'local' || env === 'crazygames');
}

function queueOrRun(fn: () => void): void {
  if (usable()) fn();
  else if (!ready) pending.push(fn);
}

function applySettings(): void {
  const s = sdk();
  audio.setMuted(s?.game?.settings?.muteAudio === true);
  s?.game?.addSettingsChangeListener?.((settings: { muteAudio?: boolean }) => {
    audio.setMuted(settings?.muteAudio === true);
  });
}

/** Must be awaited before any SDK call. Safe when the SDK is absent. */
export async function initCrazyGames(): Promise<void> {
  let s = sdk();
  for (let i = 0; i < 50 && !s; i++) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    s = sdk();
  }
  if (!s) return;
  try {
    await s.init();
    ready = true;
    if (usable()) {
      applySettings();
      s.game?.loadingStart?.();
      pending.splice(0).forEach((fn) => fn());
    } else {
      pending.length = 0;
    }
  } catch (err) {
    console.warn('CrazyGames SDK init failed', err);
  }
}

export function loadingComplete(): void {
  queueOrRun(() => {
    if (loadingStopped) return;
    loadingStopped = true;
    sdk()?.game?.loadingStop?.();
  });
}

export function gameplayStart(): void {
  queueOrRun(() => {
    loadingComplete();
    sdk()?.game?.gameplayStart?.();
  });
}

export function gameplayStop(): void {
  queueOrRun(() => sdk()?.game?.gameplayStop?.());
}

export function happyTime(): void {
  queueOrRun(() => sdk()?.game?.happytime?.());
}

export function reportProgress(percent: number): void {
  queueOrRun(() => sdk()?.game?.reportGameCompletedPercentage?.(Math.max(0, Math.min(100, percent))));
}
