function keyOf(id: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < id.length; i++) {
    const code = id.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ code, 0x5bd1e995) >>> 0;
  }
  const high = a.toString(36).padStart(KEY_HALF, '0').slice(-KEY_HALF);
  const low = b.toString(36).padStart(KEY_HALF, '0').slice(-KEY_HALF);
  return high + low;
}

function decode(buckets: SeenBuckets | undefined): Map<string, number> {
  const seen = new Map<string, number>();
  for (const [time, keys] of Object.entries(buckets ?? {})) {
    const at = Number(time);
    for (let i = 0; i + KEY_LENGTH <= keys.length; i += KEY_LENGTH) {
      seen.set(keys.slice(i, i + KEY_LENGTH), at);
    }
  }
  return seen;
}

function encode(seen: Map<string, number>): SeenBuckets {
  const buckets: SeenBuckets = {};
  for (const [key, time] of seen) {
    const bucket = String(time);
    buckets[bucket] = (buckets[bucket] ?? '') + key;
  }
  return buckets;
}

function prune({
  seen,
  cutoff,
  maxSize,
}: {
  seen: Map<string, number>;
  cutoff: number;
  maxSize: number;
}): { seen: Map<string, number>; overflowFloor: number | undefined } {
  const recent = [...seen.entries()].filter(([, time]) => time >= cutoff);
  if (recent.length <= maxSize) {
    return { seen: new Map(recent), overflowFloor: undefined };
  }
  const kept = recent.sort((x, y) => y[1] - x[1]).slice(0, maxSize);
  return { seen: new Map(kept), overflowFloor: kept[kept.length - 1][1] };
}

const KEY_HALF = 5;
const KEY_LENGTH = KEY_HALF * 2;

type SeenBuckets = Record<string, string>;

export const seenIds = { keyOf, decode, encode, prune };

export type { SeenBuckets };
