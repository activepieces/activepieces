export function turnOnState({
  enabled,
  lockedAt,
  dataUpdatedAt,
  chatFailed,
}: {
  enabled: boolean;
  lockedAt: number | null;
  dataUpdatedAt: number;
  chatFailed: boolean;
}): 'on' | 'locked' | 'ready' {
  if (enabled) return 'on';
  if (lockedAt !== null && !chatFailed && dataUpdatedAt <= lockedAt) {
    return 'locked';
  }
  return 'ready';
}
