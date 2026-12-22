/**
 * @vitest-environment jsdom
 */
import { TemplateType } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import * as React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AutomationsEmptyState } from '@/features/automations/components/automations-empty-state';

const platform = vi.hoisted(() => ({
  name: 'Acme',
  showOfficialTemplates: false,
  plan: { manageTemplatesEnabled: true },
}));

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('@/features/templates/api/templates-api', () => ({
  templatesApi: {
    list: async ({
      type,
      category,
    }: {
      type?: TemplateType;
      category?: string;
    }) => ({
      data: [
        template({ name: 'Our intake', type: TemplateType.CUSTOM }),
        template({ name: 'Lead alerts', type: TemplateType.OFFICIAL }),
      ].filter(
        (item) =>
          (type === undefined || item.type === type) &&
          (category === undefined || item.categories.includes(category)),
      ),
    }),
    getCategories: async () => ({ value: ['Sales'] }),
  },
}));
vi.mock('@/components/ui/carousel', () => ({
  Carousel: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  CarouselContent: ({ children }: React.PropsWithChildren) => (
    <div>{children}</div>
  ),
  CarouselItem: ({ children }: React.PropsWithChildren) => (
    <div>{children}</div>
  ),
  CarouselNext: () => null,
  CarouselPrevious: () => null,
}));
vi.mock('@/hooks/platform-hooks', () => ({
  platformHooks: { useCurrentPlatform: () => ({ platform }) },
}));
vi.mock('@/hooks/flags-hooks', () => ({
  flagsHooks: { useWebsiteBranding: () => ({ websiteName: 'Acme' }) },
}));
vi.mock('@/hooks/authorization-hooks', () => ({
  useAuthorization: () => ({ checkAccess: () => true }),
}));
vi.mock('@/components/providers/embed-provider', () => ({
  useEmbedding: () => ({ embedState: { isEmbedded: true, hideTables: true } }),
}));
vi.mock('@/features/flows/hooks/flow-hooks', () => ({
  flowHooks: { useStartFromScratch: () => ({ mutate: vi.fn() }) },
}));
vi.mock('@/features/tables/hooks/table-hooks', () => ({
  tableHooks: { useCreateTable: () => ({ mutate: vi.fn() }) },
}));
vi.mock('@/features/flows/components/import-flow-dialog', () => ({
  ImportFlowDialog: () => null,
}));
vi.mock('@/features/tables/components/import-table-dialog', () => ({
  ImportTableDialog: () => null,
}));
vi.mock('@/features/templates/components/use-template-dialog', () => ({
  UseTemplateDialog: () => null,
}));
vi.mock('@/features/templates/components/explore-template-card', () => ({
  ExploreTemplateCard: ({ template }: { template: { name: string } }) => (
    <h3>{template.name}</h3>
  ),
}));
vi.mock('@/features/templates/hooks/use-gradient-from-pieces', () => ({
  useGradientFromPieces: () => ({ gradient: '' }),
}));

describe('AutomationsEmptyState templates', () => {
  beforeEach(() => {
    platform.showOfficialTemplates = false;
    platform.plan.manageTemplatesEnabled = true;
  });

  it.each([
    {
      name: "only the platform's own templates by default",
      showOfficialTemplates: false,
      manageTemplatesEnabled: true,
      expected: ['Our intake'],
    },
    {
      name: 'its own templates first when the admin shows the official ones',
      showOfficialTemplates: true,
      manageTemplatesEnabled: true,
      expected: ['Our intake', 'Lead alerts'],
    },
    {
      name: 'only the official ones when the plan does not manage templates',
      showOfficialTemplates: true,
      manageTemplatesEnabled: false,
      expected: ['Lead alerts'],
    },
  ])('suggests and browses $name', async (scenario) => {
    platform.showOfficialTemplates = scenario.showOfficialTemplates;
    platform.plan.manageTemplatesEnabled = scenario.manageTemplatesEnabled;
    renderEmptyState();

    await screen.findByText(scenario.expected[0]);
    expect(templateNames(document.body)).toEqual(scenario.expected);

    fireEvent.click(screen.getByText('Use Templates'));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText(scenario.expected[0]);
    expect(templateNames(dialog)).toEqual(scenario.expected);
  });

  it('drops the picked category when the official templates are hidden again', async () => {
    platform.showOfficialTemplates = true;
    const { rerender } = renderEmptyState();
    fireEvent.click(screen.getByText('Use Templates'));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(await within(dialog).findByText('Sales'));
    await within(dialog).findByText('No templates found');

    platform.showOfficialTemplates = false;
    rerender();

    await within(dialog).findByText('Our intake');
    expect(templateNames(dialog)).toEqual(['Our intake']);
  });
});

function renderEmptyState() {
  const queryClient = new QueryClient();
  const emptyState = () => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AutomationsEmptyState
          onRefresh={vi.fn()}
          agentsVisible={false}
          userHasPermissionToWriteAgent={false}
          isCreatingAgent={false}
          onCreateAgent={vi.fn()}
        />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const { rerender } = render(emptyState());
  return { rerender: () => rerender(emptyState()) };
}

function templateNames(container: HTMLElement) {
  return within(container)
    .getAllByText(/^(Our intake|Lead alerts)$/)
    .map((element) => element.textContent);
}

function template({ name, type }: { name: string; type: TemplateType }) {
  return {
    id: name,
    name,
    type,
    summary: '',
    tags: [],
    categories: [],
    flows: [],
  };
}
