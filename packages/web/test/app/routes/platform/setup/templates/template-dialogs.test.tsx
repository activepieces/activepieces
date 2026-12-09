/**
 * @vitest-environment jsdom
 */
import { FlowTriggerType, Template } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const { createMock, updateMock } = vi.hoisted(() => ({
  createMock: vi.fn(),
  updateMock: vi.fn(),
}));

vi.mock('i18next', () => ({ t: (key: string) => key }));

vi.mock('@/features/templates', () => ({
  templatesApi: { create: createMock, update: updateMock },
}));

vi.mock('@/hooks/user-hooks', () => ({
  userHooks: { useCurrentUser: () => ({ data: undefined }) },
}));

vi.mock('@/features/flows', () => ({
  templateUtils: {
    extractFlow: (text: string) =>
      text === 'good'
        ? {
            displayName: 'Good flow',
            valid: true,
            schemaVersion: null,
            trigger: {
              name: 'trigger',
              valid: false,
              displayName: 'Select Trigger',
              type: FlowTriggerType.EMPTY,
              settings: {},
              lastUpdatedDate: '2026-01-01T00:00:00.000Z',
            },
          }
        : null,
  },
}));

const { CreateTemplateDialog } = await import(
  '@/app/routes/platform/setup/templates/create-template-dialog'
);
const { UpdateTemplateDialog } = await import(
  '@/app/routes/platform/setup/templates/update-template-dialog'
);

const template = { id: 't1', name: 'Template', description: '' } as Template;

it.each([
  {
    name: 'create',
    dialog: (
      <CreateTemplateDialog onDone={() => undefined}>
        <button>open</button>
      </CreateTemplateDialog>
    ),
    sentFlows: () => createMock.mock.calls.map(([request]) => request.flows),
  },
  {
    name: 'update',
    dialog: (
      <UpdateTemplateDialog onDone={() => undefined} template={template}>
        <button>open</button>
      </UpdateTemplateDialog>
    ),
    sentFlows: () => updateMock.mock.calls.map(([, request]) => request.flows),
  },
])(
  '$name: a bad file after a good one does not save the good one',
  async ({ dialog, sentFlows }) => {
    createMock.mockResolvedValue(undefined);
    updateMock.mockResolvedValue(undefined);
    render(
      <QueryClientProvider client={new QueryClient()}>
        {dialog}
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByText('open'));
    fireEvent.change(await screen.findByPlaceholderText('Template Name'), {
      target: { value: 'Template' },
    });
    const pick = (text: string) =>
      fireEvent.change(document.querySelector('#template') as HTMLInputElement, {
        target: { files: [{ name: `${text}.json`, text: async () => text }] },
      });
    pick('good');
    await new Promise((resolve) => setTimeout(resolve));
    pick('bad');
    await screen.findByText('Invalid JSON');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(sentFlows().flat().filter(Boolean)).toEqual([]);
  },
);
