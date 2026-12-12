import { invalidateClientApiCache } from '../services/api';

export interface RefreshStatusState {
  active: boolean;
  progress: number;
  done: boolean;
  label?: string;
}

type RefreshListener = (state: RefreshStatusState) => void;

const listeners = new Set<RefreshListener>();
let activeCount = 0;
let hideTimer: number | null = null;
let rampTimer: number | null = null;
let currentState: RefreshStatusState = {
  active: false,
  progress: 0,
  done: false,
};

function emit(next: RefreshStatusState) {
  currentState = next;
  for (const listener of listeners) {
    listener(next);
  }
}

export function subscribeRefreshStatus(listener: RefreshListener): () => void {
  listeners.add(listener);
  listener(currentState);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Invalidates client GET cache and drives the top status/progress bar
 * for the duration of an explicit user-triggered refresh.
 */
export async function runWithStatusBarRefresh(
  task?: () => Promise<unknown> | unknown,
  label?: string
): Promise<void> {
  if (typeof window === 'undefined') {
    await task?.();
    return;
  }

  if (hideTimer !== null) {
    window.clearTimeout(hideTimer);
    hideTimer = null;
  }
  if (rampTimer !== null) {
    window.clearTimeout(rampTimer);
    rampTimer = null;
  }

  activeCount += 1;
  invalidateClientApiCache();

  emit({
    active: true,
    progress: 32,
    done: false,
    label,
  });

  rampTimer = window.setTimeout(() => {
    if (activeCount > 0) {
      emit({
        active: true,
        progress: 78,
        done: false,
        label,
      });
    }
  }, 120);

  const startedAt = Date.now();
  try {
    await task?.();
  } finally {
    const elapsed = Date.now() - startedAt;
    const minVisibleMs = 360;
    if (elapsed < minVisibleMs) {
      await new Promise((resolve) => window.setTimeout(resolve, minVisibleMs - elapsed));
    }

    activeCount = Math.max(0, activeCount - 1);
    if (activeCount === 0) {
      if (rampTimer !== null) {
        window.clearTimeout(rampTimer);
        rampTimer = null;
      }
      emit({
        active: true,
        progress: 100,
        done: true,
        label,
      });
      hideTimer = window.setTimeout(() => {
        if (activeCount === 0) {
          emit({
            active: false,
            progress: 0,
            done: false,
          });
        }
      }, 650);
    }
  }
}
