import cloudsPainting from '@/assets/img/templates/clouds.webp';
import meadowPainting from '@/assets/img/templates/meadow.webp';

function deal({ templateIds, random }: DealParams): Map<string, TemplateSky> {
  const clouds = shuffled({ items: cropsOf(cloudsPainting), random });
  const meadows = shuffled({ items: cropsOf(meadowPainting), random });
  const skies = clouds.flatMap((cloud, index) => [cloud, meadows[index]]);
  return new Map(
    templateIds.map((id, index) => [id, skies[index % skies.length]]),
  );
}

function cropsOf(image: string): TemplateSky[] {
  return SIZES.flatMap((size) =>
    HORIZONTAL.flatMap((x) =>
      VERTICAL.flatMap((y) =>
        [false, true].map((flip) => ({
          image,
          size,
          position: `${x} ${y}`,
          flip,
        })),
      ),
    ),
  );
}

function shuffled<Item>({
  items,
  random,
}: {
  items: Item[];
  random: () => number;
}): Item[] {
  return items
    .map((item) => ({ item, key: random() }))
    .sort((a, b) => a.key - b.key)
    .map(({ item }) => item);
}

const SIZES = ['175%', '210%', '250%'];
const HORIZONTAL = ['10%', '45%', '80%'];
const VERTICAL = ['0%', '12%'];

export const templateSkies = { deal };

export type TemplateSky = {
  image: string;
  size: string;
  position: string;
  flip: boolean;
};

type DealParams = {
  templateIds: string[];
  random: () => number;
};
