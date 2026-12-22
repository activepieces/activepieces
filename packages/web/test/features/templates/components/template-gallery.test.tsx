/**
 * @vitest-environment jsdom
 */
import {
  Template,
  TemplateStatus,
  TemplateTelemetryEventType,
  TemplateType,
} from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { motionValue } from 'motion/react';
import * as React from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TemplateGallery } from '@/features/templates/components/template-gallery';

const server = vi.hoisted(() => {
  const templates: { type: string }[] = [];
  const usage: { templateId: string; count: number }[] = [];
  return {
    templates,
    usage,
    platform: {
      showOfficialTemplates: false,
      plan: { manageTemplatesEnabled: false },
    },
    sendEvent: vi.fn(async () => undefined),
  };
});

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('@/features/templates/api/templates-api', () => ({
  templatesApi: {
    list: async ({ type }: { type?: string }) => ({
      data: server.templates.filter(
        (template) => type === undefined || template.type === type,
      ),
    }),
    listPopular: async () => ({ data: server.usage }),
    getCategories: async () => ({ value: [] }),
  },
}));
vi.mock('@/features/templates/api/templates-telemetry-api', () => ({
  templatesTelemetryApi: { sendEvent: server.sendEvent },
}));
vi.mock('@/hooks/platform-hooks', () => ({
  platformHooks: {
    useCurrentPlatform: () => ({
      platform: server.platform,
    }),
  },
}));
vi.mock('@/features/pieces', () => {
  const summaries: unknown[] = [];
  return {
    piecesHooks: { usePieceSummariesByNames: () => ({ summaries }) },
  };
});

const observers = new Set<OnIntersect>();

describe('TemplateGallery', () => {
  beforeEach(() => {
    observers.clear();
    server.sendEvent.mockClear();
    server.usage = [];
    server.platform.showOfficialTemplates = false;
    server.platform.plan.manageTemplatesEnabled = false;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private readonly callback: OnIntersect) {}
        observe() {
          observers.add(this.callback);
        }
        disconnect() {
          observers.delete(this.callback);
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows 24 cards, then 24 more each time the end comes near', async () => {
    await renderGallery(sixtyTemplates());
    expect(cards()).toHaveLength(24);

    reachEnd();
    expect(cards()).toHaveLength(48);

    reachEnd();
    expect(cards()).toHaveLength(60);
  });

  it('starts again from the first 24 when the search or chip changes', async () => {
    await renderGallery(sixtyTemplates());

    reachEnd();
    fireEvent.click(screen.getByRole('button', { name: 'Sales' }));
    expect(cards()).toHaveLength(24);

    reachEnd();
    expect(cards()).toHaveLength(30);
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'template' },
    });
    expect(cards()).toHaveLength(24);
  });

  it('keeps the sky of a card while searching and filtering', async () => {
    await renderGallery(sixtyTemplates());
    const before = skyOf('Template 1');

    fireEvent.click(screen.getByRole('button', { name: 'Marketing' }));
    expect(skyOf('Template 1')).toBe(before);

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'template 1' },
    });
    expect(skyOf('Template 1')).toBe(before);
  });

  it('shows placeholders until the templates arrive', async () => {
    mountGallery([template({ id: 'a', name: 'Lead alerts' })]);
    expect(screen.getAllByTestId('template-gallery-skeleton')).toHaveLength(1);
    expect(screen.queryAllByTestId('template-gallery-empty')).toHaveLength(0);

    await screen.findAllByTestId('template-art-card');
    expect(screen.queryAllByTestId('template-gallery-skeleton')).toHaveLength(
      0,
    );
  });

  it("shows a platform's own templates when its plan manages them", async () => {
    server.platform.plan.manageTemplatesEnabled = true;
    server.usage = [{ templateId: 'custom', count: 3 }];
    await renderGallery([
      template({ id: 'official', name: 'Lead alerts' }),
      template({ id: 'custom', name: 'Our intake', type: TemplateType.CUSTOM }),
    ]);

    expect(cards()).toHaveLength(1);
    expect(screen.queryAllByRole('button', { name: 'Popular' })).toHaveLength(
      0,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Our intake' }));
    expect(screen.getAllByText('/templates/custom')).toHaveLength(1);
    expect(server.sendEvent).not.toHaveBeenCalled();
  });

  it('adds the official templates after its own when the admin shows them', async () => {
    server.platform.plan.manageTemplatesEnabled = true;
    server.platform.showOfficialTemplates = true;
    server.usage = [{ templateId: 'custom', count: 3 }];
    await renderGallery([
      template({ id: 'official', name: 'Lead alerts' }),
      template({ id: 'custom', name: 'Our intake', type: TemplateType.CUSTOM }),
    ]);

    expect(cards().map((card) => card.textContent)).toEqual([
      expect.stringContaining('Our intake'),
      expect.stringContaining('Lead alerts'),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Popular' }));
    expect(cards()).toHaveLength(1);
  });

  it('opens an official template and counts the view', async () => {
    await renderGallery([template({ id: 'official', name: 'Lead alerts' })]);

    fireEvent.click(screen.getByRole('button', { name: 'Lead alerts' }));
    expect(screen.getAllByText('/templates/official')).toHaveLength(1);
    expect(server.sendEvent).toHaveBeenCalledExactlyOnceWith({
      eventType: TemplateTelemetryEventType.VIEW,
      templateId: 'official',
    });
  });
});

async function renderGallery(templates: Template[]) {
  mountGallery(templates);
  await screen.findAllByTestId('template-art-card');
}

function mountGallery(templates: Template[]) {
  server.templates = templates;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/chat']}>
        <TemplateGallery
          active
          revealProgress={motionValue(1)}
          onShowChat={vi.fn()}
          onShowGallery={vi.fn()}
          onAskChat={vi.fn()}
        />
        <CurrentPath />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function CurrentPath() {
  return <output>{useLocation().pathname}</output>;
}

function cards(): HTMLElement[] {
  return screen.queryAllByTestId('template-art-card');
}

function skyOf(name: string): string | null {
  const card = cards().find((element) =>
    within(element).queryByRole('button', { name }),
  );
  return card
    ? within(card).getByTestId('template-art-sky').getAttribute('style')
    : null;
}

function reachEnd() {
  act(() => {
    [...observers].forEach((callback) => callback([{ isIntersecting: true }]));
  });
}

function sixtyTemplates(): Template[] {
  return Array.from({ length: 60 }, (_, index) =>
    template({
      id: `t${index}`,
      name: `Template ${index}`,
      categories: [index % 2 === 0 ? 'Sales' : 'Marketing'],
    }),
  );
}

function template(overrides: Partial<Template> & { id: string }): Template {
  return {
    created: '2026-01-01T00:00:00.000Z',
    updated: '2026-01-01T00:00:00.000Z',
    name: overrides.id,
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

type OnIntersect = (entries: { isIntersecting: boolean }[]) => void;
