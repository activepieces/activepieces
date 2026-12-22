import { partition, unique } from '@activepieces/core-utils';
import { PopularTemplate, Template, TemplateType } from '@activepieces/shared';

function view({
  templates,
  usage,
  preferredOrder,
  search,
  filter,
}: ViewParams): TemplateGalleryView {
  return {
    chips: [
      { kind: 'all' },
      ...popularChip({ templates, usage }),
      ...categoryChips({ templates, preferredOrder }),
    ],
    templates: applyFilter({ templates, usage, filter }).filter((template) =>
      matchesSearch({ template, search }),
    ),
  };
}

function defaultOrder(templates: Template[]): Template[] {
  return partition(
    templates,
    (template) => template.type === TemplateType.CUSTOM,
  ).flatMap(featuredFirst);
}

function featuredFirst(templates: Template[]): Template[] {
  return partition(templates, (template) =>
    categoryNames(template).includes(FEATURED),
  ).flat();
}

function applyFilter({
  templates,
  usage,
  filter,
}: Pick<ViewParams, 'templates' | 'usage' | 'filter'>): Template[] {
  switch (filter.kind) {
    case 'all':
      return defaultOrder(templates);
    case 'category':
      return defaultOrder(
        templates.filter((template) =>
          categoryNames(template).includes(filter.name),
        ),
      );
    case 'popular':
      return mostUsedFirst({ templates, usage });
  }
}

function mostUsedFirst({
  templates,
  usage,
}: Pick<ViewParams, 'templates' | 'usage'>): Template[] {
  const counts = new Map(
    usage.map(({ templateId, count }) => [templateId, count]),
  );
  const uses = (template: Template) => counts.get(template.id) ?? 0;
  return templates
    .filter((template) => uses(template) > 0)
    .sort((a, b) => uses(b) - uses(a))
    .slice(0, POPULAR_LIMIT);
}

function matchesSearch({
  template,
  search,
}: {
  template: Template;
  search: string;
}): boolean {
  const searchable = [
    template.name,
    template.summary,
    template.description,
    template.author,
    ...template.categories,
    ...template.pieces.map(pieceLabel),
  ]
    .join(' ')
    .toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => searchable.includes(word));
}

function pieceLabel(pieceName: string): string {
  return pieceName.replace('@activepieces/piece-', '').replaceAll('-', ' ');
}

function popularChip({
  templates,
  usage,
}: Pick<ViewParams, 'templates' | 'usage'>): TemplateGalleryFilter[] {
  return mostUsedFirst({ templates, usage }).length > 0
    ? [{ kind: 'popular' }]
    : [];
}

function categoryChips({
  templates,
  preferredOrder,
}: Pick<ViewParams, 'templates' | 'preferredOrder'>): TemplateGalleryFilter[] {
  const order = [FEATURED, ...preferredOrder.map(categoryName)];
  const rank = (name: string) =>
    order.includes(name) ? order.indexOf(name) : order.length;
  return unique(templates.flatMap(categoryNames))
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .map((name) => ({ kind: 'category', name }));
}

function categoryNames(template: Template): string[] {
  return template.categories.map(categoryName);
}

function categoryName(category: string): string {
  return category.replace(/^[^\p{L}\p{N}]+/u, '').trim();
}

const FEATURED = 'Featured';
const POPULAR_LIMIT = 12;

export const templateGallery = { view };

export type TemplateGalleryFilter =
  | { kind: 'all' }
  | { kind: 'popular' }
  | { kind: 'category'; name: string };

export type TemplateGalleryView = {
  chips: TemplateGalleryFilter[];
  templates: Template[];
};

type ViewParams = {
  templates: Template[];
  usage: PopularTemplate[];
  preferredOrder: string[];
  search: string;
  filter: TemplateGalleryFilter;
};
