import { Template } from '@activepieces/shared';

function categoryLabel(category: string): string {
  return category.replace(/^[^\p{L}\p{N}]+/u, '').trim();
}

function orderedCategories({
  templates,
  preferredOrder,
}: {
  templates: Template[];
  preferredOrder: string[];
}): ExploreCategory[] {
  const counts = new Map<string, number>();
  for (const template of templates) {
    for (const category of template.categories ?? []) {
      counts.set(category, (counts.get(category) ?? 0) + 1);
    }
  }
  const rank = (category: string): number => {
    if (category === FEATURED) return -1;
    const index = preferredOrder.findIndex(
      (preferred) => categoryLabel(preferred) === categoryLabel(category),
    );
    return index === -1 ? preferredOrder.length : index;
  };
  return [...counts.entries()]
    .map(([name, count]) => ({ name, label: categoryLabel(name), count }))
    .sort(
      (a, b) => rank(a.name) - rank(b.name) || a.label.localeCompare(b.label),
    );
}

function matches({
  template,
  search,
}: {
  template: Template;
  search: string;
}): boolean {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = [
    template.name,
    template.summary,
    template.description,
    template.author,
    ...(template.categories ?? []),
    ...template.pieces.map(pieceLabel),
  ]
    .join(' ')
    .toLowerCase();
  return words.every((word) => haystack.includes(word));
}

function inCategory({
  template,
  category,
}: {
  template: Template;
  category: string;
}): boolean {
  return (template.categories ?? []).includes(category);
}

function visible({
  templates,
  search,
  category,
}: {
  templates: Template[];
  search: string;
  category: string;
}): Template[] {
  const filtered = templates.filter(
    (template) =>
      matches({ template, search }) &&
      (category === ALL || inCategory({ template, category })),
  );
  const featuredFirst = (template: Template) =>
    inCategory({ template, category: FEATURED }) ? 0 : 1;
  return [...filtered].sort((a, b) => featuredFirst(a) - featuredFirst(b));
}

function timeSaved(template: Template): string | null {
  const tag = template.tags.find((tag) => /hour|minute/i.test(tag.title));
  return tag?.title ?? null;
}

function pieceLabel(pieceName: string): string {
  return pieceName.replace('@activepieces/piece-', '').replaceAll('-', ' ');
}

const FEATURED = 'Featured';
const ALL = 'All';

export const exploreUtils = {
  categoryLabel,
  orderedCategories,
  matches,
  inCategory,
  visible,
  timeSaved,
  FEATURED,
  ALL,
};

export type ExploreCategory = {
  name: string;
  label: string;
  count: number;
};
