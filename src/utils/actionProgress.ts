export interface ActionProgressState {
  active: boolean;
  label: string;
}

type ActionProgressListener = (state: ActionProgressState) => void;

let currentState: ActionProgressState = { active: false, label: '' };
const listeners = new Set<ActionProgressListener>();
const inflightKeys = new Set<string>();
let activeCount = 0;

function emit(): void {
  const snapshot = { ...currentState };
  for (const listener of listeners) {
    listener(snapshot);
  }
}

export function subscribeActionProgress(listener: ActionProgressListener): () => void {
  listeners.add(listener);
  listener({ ...currentState });
  return () => {
    listeners.delete(listener);
  };
}

export function isActionInflight(dedupKey: string): boolean {
  return inflightKeys.has(dedupKey);
}

/**
 * Runs an async task under a global performing-task overlay while deduplicating
 * rapid double-clicks on the same action key.
 */
export async function runWithActionProgress<T>(
  label: string,
  task: () => Promise<T>,
  dedupKey?: string
): Promise<T | undefined> {
  if (dedupKey && inflightKeys.has(dedupKey)) {
    return undefined;
  }
  if (dedupKey) {
    inflightKeys.add(dedupKey);
  }
  activeCount += 1;
  currentState = { active: true, label };
  emit();

  try {
    return await task();
  } finally {
    if (dedupKey) {
      inflightKeys.delete(dedupKey);
    }
    activeCount = Math.max(0, activeCount - 1);
    if (activeCount === 0) {
      currentState = { active: false, label: '' };
    }
    emit();
  }
}
