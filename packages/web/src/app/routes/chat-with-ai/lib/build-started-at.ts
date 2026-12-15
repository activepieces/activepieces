const seen = new Map<string, string>();

export function buildStartedAt({
  buildId,
  phase,
}: {
  buildId: string;
  phase: string;
}): string {
  const key = `${buildId}:${phase}`;
  const known = seen.get(key);
  if (known) return known;
  const now = new Date().toISOString();
  seen.set(key, now);
  return now;
}
