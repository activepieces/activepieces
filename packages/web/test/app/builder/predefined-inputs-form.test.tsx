/**
 * @vitest-environment jsdom
 */
import { PropertyType } from '@activepieces/pieces-framework';
import { FieldControlMode, PredefinedInputs } from '@activepieces/shared';
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { UseFormReturn } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

type MockStoreState = {
  predefinedInputs: PredefinedInputs;
  setPredefinedInputs: (next: PredefinedInputs) => void;
  selectedAction: {
    name: string;
    requireAuth: boolean;
    props: Record<string, unknown>;
  };
  selectedPiece: { pieceName: string };
};

let storeState: MockStoreState;
const listeners = new Set<() => void>();
const capturedForms = new Map<string, UseFormReturn<Record<string, unknown>>>();

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('@/lib/authentication-session', () => ({
  authenticationSession: {
    getProjectId: () => 'proj-1',
    getCurrentUserId: () => 'user-1',
    getPlatformId: () => 'plat-1',
    subscribe: () => () => undefined,
  },
}));
vi.mock('@/features/connections', () => ({
  appConnectionsQueries: {
    useAppConnections: () => ({ isLoading: false, data: [] }),
  },
}));
vi.mock('@/features/pieces', async () => {
  const { formUtils } = await import('@/features/pieces/utils/form-utils');
  return {
    formUtils,
    piecesHooks: {
      usePieces: () => ({
        isLoading: false,
        pieces: [{ name: '@activepieces/piece-test', version: '0.1.0' }],
      }),
    },
  };
});
vi.mock('@/features/agents', () => {
  const usePieceToolsDialogStore = Object.assign(
    () => {
      const [, forceRender] = React.useReducer((n: number) => n + 1, 0);
      React.useEffect(() => {
        listeners.add(forceRender);
        return () => {
          listeners.delete(forceRender);
        };
      }, []);
      return storeState;
    },
    {
      getState: () => storeState,
    },
  );
  return { usePieceToolsDialogStore };
});
vi.mock('@/components/ui/select', () => ({
  Select: ({
    value,
    onValueChange,
    children,
  }: {
    value: string;
    onValueChange: (value: string) => void;
    children: React.ReactNode;
  }) => (
    <select
      data-testid="mode-select"
      value={value}
      onChange={(e) => onValueChange(e.target.value)}
    >
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  SelectItem: ({
    value,
    children,
  }: {
    value: string;
    children: React.ReactNode;
  }) => <option value={value}>{children}</option>,
}));
vi.mock('@/components/ui/scroll-area', () => ({
  ScrollArea: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock(
  '@/app/builder/piece-properties/properties-utils',
  () => ({
    selectGenericFormComponentForProperty: ({
      propertyName,
      form,
    }: {
      propertyName: string;
      form: UseFormReturn<Record<string, unknown>>;
    }) => {
      capturedForms.set(propertyName, form);
      return <div data-testid={`input-${propertyName}`} />;
    },
  }),
);

import { PredefinedInputsForm } from '@/app/builder/step-settings/agent-settings/predefined-inputs-form';

function setupStore(
  props: Record<string, unknown>,
  initialFields: PredefinedInputs['fields'] = {},
) {
  storeState = {
    predefinedInputs: { fields: initialFields },
    setPredefinedInputs: (next: PredefinedInputs) => {
      storeState = { ...storeState, predefinedInputs: next };
      listeners.forEach((fn) => fn());
    },
    selectedAction: {
      name: 'test_action',
      requireAuth: false,
      props,
    },
    selectedPiece: { pieceName: '@activepieces/piece-test' },
  };
}

describe('PredefinedInputsForm', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    capturedForms.clear();
    listeners.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('persists nested DYNAMIC and structured ARRAY edits under the top-level property key', async () => {
    setupStore(
      {
        values: {
          type: PropertyType.DYNAMIC,
          displayName: 'Values',
          required: true,
        },
        headers: {
          type: PropertyType.ARRAY,
          displayName: 'Headers',
          required: false,
          properties: {
            key: {
              type: PropertyType.SHORT_TEXT,
              displayName: 'Key',
              required: true,
            },
          },
        },
      },
      {
        values: { mode: FieldControlMode.CHOOSE_YOURSELF, value: {} },
        headers: { mode: FieldControlMode.CHOOSE_YOURSELF, value: [] },
      },
    );

    await act(async () => {
      root.render(<PredefinedInputsForm />);
    });

    const form = capturedForms.get('values')!;
    expect(form).toBeDefined();

    await act(async () => {
      form.setValue('values.column_a', 'Alice');
    });

    expect(storeState.predefinedInputs.fields.values).toEqual({
      mode: FieldControlMode.CHOOSE_YOURSELF,
      value: { column_a: 'Alice' },
    });

    await act(async () => {
      form.setValue('headers.0.key', 'X-Api-Key');
    });

    expect(storeState.predefinedInputs.fields.headers).toEqual({
      mode: FieldControlMode.CHOOSE_YOURSELF,
      value: [{ key: 'X-Api-Key' }],
    });
  });

  it('initializes non-string fields with typed defaults when switching to CHOOSE_YOURSELF', async () => {
    setupStore({
      enabled: {
        type: PropertyType.CHECKBOX,
        displayName: 'Enabled',
        required: false,
      },
      items: {
        type: PropertyType.ARRAY,
        displayName: 'Items',
        required: false,
      },
      metadata: {
        type: PropertyType.OBJECT,
        displayName: 'Metadata',
        required: false,
      },
      dynamicFields: {
        type: PropertyType.DYNAMIC,
        displayName: 'Dynamic Fields',
        required: false,
      },
      withDefault: {
        type: PropertyType.CHECKBOX,
        displayName: 'With Default',
        required: false,
        defaultValue: true,
      },
    });

    await act(async () => {
      root.render(<PredefinedInputsForm />);
    });

    const selects = Array.from(
      container.querySelectorAll<HTMLSelectElement>(
        '[data-testid="mode-select"]',
      ),
    );
    expect(selects).toHaveLength(5);

    await act(async () => {
      for (const select of selects) {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLSelectElement.prototype,
          'value',
        )?.set;
        setter?.call(select, FieldControlMode.CHOOSE_YOURSELF);
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });

    expect(storeState.predefinedInputs.fields.enabled.value).toBe(false);
    expect(storeState.predefinedInputs.fields.items.value).toEqual([]);
    expect(storeState.predefinedInputs.fields.metadata.value).toEqual({});
    expect(storeState.predefinedInputs.fields.dynamicFields.value).toEqual({});
    expect(storeState.predefinedInputs.fields.withDefault.value).toBe(true);
  });
});
