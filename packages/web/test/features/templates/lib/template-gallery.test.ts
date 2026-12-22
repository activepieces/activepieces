import {
  PopularTemplate,
  Template,
  TemplateStatus,
  TemplateType,
} from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import {
  templateGallery,
  TemplateGalleryFilter,
} from '@/features/templates/lib/template-gallery';

function template({
  id,
  ...overrides
}: Partial<Template> & { id: string }): Template {
  return {
    id,
    created: '2026-01-01T00:00:00.000Z',
    updated: '2026-01-01T00:00:00.000Z',
    name: id,
    type: TemplateType.OFFICIAL,
    summary: '',
    description: '',
    tags: [],
    blogUrl: null,
    metadata: null,
    author: '',
    categories: [],
    pieces: [],
    platformId: null,
    status: TemplateStatus.PUBLISHED,
    ...overrides,
  };
}

function view({
  templates,
  usage = [],
  preferredOrder = [],
  search = '',
  filter = { kind: 'all' },
}: {
  templates: Template[];
  usage?: PopularTemplate[];
  preferredOrder?: string[];
  search?: string;
  filter?: TemplateGalleryFilter;
}) {
  const result = templateGallery.view({
    templates,
    usage,
    preferredOrder,
    search,
    filter,
  });
  return { chips: result.chips, ids: result.templates.map(({ id }) => id) };
}

describe('templateGallery.view', () => {
  it('lists the categories in use: Featured, then the preferred order, then A to Z', () => {
    const { chips } = view({
      templates: [
        template({ id: 'a', categories: ['Support', 'Finance'] }),
        template({ id: 'b', categories: ['Marketing', 'Sales'] }),
        template({ id: 'c', categories: ['Featured', 'Sales'] }),
      ],
      preferredOrder: ['Sales', 'Unused', 'Marketing'],
    });

    expect(chips).toEqual([
      { kind: 'all' },
      { kind: 'category', name: 'Featured' },
      { kind: 'category', name: 'Sales' },
      { kind: 'category', name: 'Marketing' },
      { kind: 'category', name: 'Finance' },
      { kind: 'category', name: 'Support' },
    ]);
  });

  it('drops a leading emoji from category names', () => {
    const { chips } = view({
      templates: [
        template({ id: 'a', categories: ['📣 Marketing'] }),
        template({ id: 'b', categories: ['💼 Sales', '⭐ Featured'] }),
      ],
      preferredOrder: ['🛒 Sales', 'Marketing'],
    });

    expect(chips).toEqual([
      { kind: 'all' },
      { kind: 'category', name: 'Featured' },
      { kind: 'category', name: 'Sales' },
      { kind: 'category', name: 'Marketing' },
    ]);
  });

  it.each([
    ['name', { name: 'Invoice reminder' }],
    ['summary', { summary: 'Sends an invoice reminder' }],
    ['description', { description: 'Reminder for each unpaid INVOICE' }],
    ['author', { author: 'Invoice Reminder Inc' }],
    ['category', { categories: ['Invoice', 'Reminder'] }],
    ['app name', { pieces: ['@activepieces/piece-invoice-reminder'] }],
  ])('finds a template by its %s', (_field, overrides) => {
    const { ids } = view({
      templates: [
        template({ id: 'match', ...overrides }),
        template({ id: 'other', name: 'Invoice archive' }),
      ],
      search: '  reminder Invoice ',
    });

    expect(ids).toEqual(['match']);
  });

  it('needs every search word, even when they sit in different fields', () => {
    const { ids } = view({
      templates: [
        template({
          id: 'both',
          name: 'Lead alert',
          pieces: ['@activepieces/piece-google-sheets'],
        }),
        template({ id: 'one', name: 'Lead alert' }),
      ],
      search: 'lead google sheets',
    });

    expect(ids).toEqual(['both']);
  });

  it('shows only the templates in the picked category', () => {
    const { ids } = view({
      templates: [
        template({ id: 'a', categories: ['💼 Sales'] }),
        template({ id: 'b', categories: ['Marketing'] }),
        template({ id: 'c', categories: ['Marketing', 'Sales'] }),
      ],
      filter: { kind: 'category', name: 'Sales' },
    });

    expect(ids).toEqual(['a', 'c']);
  });

  it('puts Featured templates first and otherwise keeps their order', () => {
    const templates = [
      template({ id: 'a', categories: ['Sales'] }),
      template({ id: 'b', categories: ['Sales', '⭐ Featured'] }),
      template({ id: 'c', categories: ['Sales'] }),
      template({ id: 'd', categories: ['Featured', 'Sales'] }),
    ];

    expect(view({ templates }).ids).toEqual(['b', 'd', 'a', 'c']);
    expect(
      view({ templates, filter: { kind: 'category', name: 'Sales' } }).ids,
    ).toEqual(['b', 'd', 'a', 'c']);
  });

  it('shows only used templates under Popular, most used first', () => {
    const { ids } = view({
      templates: [
        template({ id: 'unused', categories: ['Featured'] }),
        template({ id: 'some', categories: ['Featured'] }),
        template({ id: 'most' }),
      ],
      usage: [
        { templateId: 'some', count: 2 },
        { templateId: 'most', count: 7 },
        { templateId: 'not-listed', count: 9 },
      ],
      filter: { kind: 'popular' },
    });

    expect(ids).toEqual(['most', 'some']);
  });

  it('fills Popular with the 12 most used templates it can show', () => {
    const listed = Array.from({ length: 14 }, (_, index) =>
      template({ id: `listed-${index}`, name: index === 13 ? 'Rare' : 'Busy' }),
    );
    const usage = [
      ...Array.from({ length: 12 }, (_, index) => ({
        templateId: `old-${index}`,
        count: 100,
      })),
      ...listed.map(({ id }, index) => ({ templateId: id, count: 50 - index })),
    ];
    const popular: TemplateGalleryFilter = { kind: 'popular' };

    expect(view({ templates: listed, usage, filter: popular }).ids).toEqual(
      listed.slice(0, 12).map(({ id }) => id),
    );
    expect(
      view({ templates: listed, usage, filter: popular, search: 'rare' }).ids,
    ).toEqual([]);
  });

  it('offers the Popular chip only when a listed template has been used', () => {
    const templates = [template({ id: 'a', categories: ['Sales'] })];
    const sales = { kind: 'category', name: 'Sales' };

    expect(
      view({ templates, usage: [{ templateId: 'a', count: 1 }] }).chips,
    ).toEqual([{ kind: 'all' }, { kind: 'popular' }, sales]);
    expect(view({ templates }).chips).toEqual([{ kind: 'all' }, sales]);
    expect(
      view({ templates, usage: [{ templateId: 'not-listed', count: 3 }] })
        .chips,
    ).toEqual([{ kind: 'all' }, sales]);
  });

  it('keeps a real category called Popular apart from the Popular chip', () => {
    const templates = [
      template({ id: 'used' }),
      template({ id: 'labelled', categories: ['Popular'] }),
    ];
    const usage = [{ templateId: 'used', count: 4 }];
    const category: TemplateGalleryFilter = {
      kind: 'category',
      name: 'Popular',
    };

    expect(view({ templates, usage }).chips).toEqual([
      { kind: 'all' },
      { kind: 'popular' },
      category,
    ]);
    expect(view({ templates, usage, filter: { kind: 'popular' } }).ids).toEqual(
      ['used'],
    );
    expect(view({ templates, usage, filter: category }).ids).toEqual([
      'labelled',
    ]);
  });

  it("puts a platform's own templates before the official ones, Featured first in each", () => {
    const templates = [
      template({ id: 'official' }),
      template({ id: 'official-featured', categories: ['Featured', 'Sales'] }),
      template({ id: 'own', type: TemplateType.CUSTOM, categories: ['Sales'] }),
      template({
        id: 'own-featured',
        type: TemplateType.CUSTOM,
        categories: ['Featured'],
      }),
    ];

    expect(view({ templates }).ids).toEqual([
      'own-featured',
      'own',
      'official-featured',
      'official',
    ]);
    expect(
      view({ templates, filter: { kind: 'category', name: 'Sales' } }).ids,
    ).toEqual(['own', 'official-featured']);
  });
});
