import { describe, expect, it } from 'vitest';

import { templateSkies } from '@/features/templates/lib/template-skies';

describe('templateSkies.deal', () => {
  it('alternates the paintings and repeats no sky before all 72 are used', () => {
    const skies = dealt({ count: 72, random: seededRandom(1) });
    const neighboursMatch = skies.some(
      (sky, index) => index > 0 && sky.image === skies[index - 1].image,
    );

    expect(new Set(skies.map((sky) => JSON.stringify(sky))).size).toBe(72);
    expect(neighboursMatch).toBe(false);
    expect(dealt({ count: 73, random: seededRandom(1) })[72]).toEqual(skies[0]);
  });

  it('deals a different order for each source of randomness', () => {
    const first = dealt({ count: 12, random: seededRandom(1) });
    const second = dealt({ count: 12, random: seededRandom(2) });

    expect(second).not.toEqual(first);
  });
});

function dealt({ count, random }: { count: number; random: () => number }) {
  const templateIds = Array.from({ length: count }, (_, index) => `t${index}`);
  const skies = templateSkies.deal({ templateIds, random });
  return templateIds.flatMap((id) => skies.get(id) ?? []);
}

function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}
