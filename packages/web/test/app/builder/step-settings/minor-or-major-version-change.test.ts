// @vitest-environment jsdom
import {
  PieceAuth,
  PieceMetadataModel,
  PiecePropertyMap,
  Property,
  TriggerBase,
} from '@activepieces/pieces-framework';
import {
  FlowActionType,
  FlowOperationRequest,
  FlowOperationType,
  FlowTriggerType,
  PieceAction,
  PieceTrigger,
  PropertyExecutionType,
  PropertySettings,
} from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { VersionChangeMarks } from '@/app/builder/state/canvas-state';
import { changeVersionUtils } from '@/app/builder/step-settings/update-piece-version-dialog/update-piece-version-utils';
import { useVersionChange } from '@/app/builder/step-settings/update-piece-version-dialog/use-version-change';
import {
  VersionChangeIssueReason,
  versionChangeIssues,
} from '@/app/builder/step-settings/update-piece-version-dialog/version-change-issues';
import { ValueKind } from '@/features/pieces';

const applyOperation = vi.fn<(operation: FlowOperationRequest) => void>();

const hookState = vi.hoisted(
  (): {
    marks: VersionChangeMarks | null;
    marksWhenApplied: (VersionChangeMarks | null)[];
    currentPiece: unknown;
    targetPiece: unknown;
  } => ({
    marks: null,
    marksWhenApplied: [],
    currentPiece: undefined,
    targetPiece: undefined,
  }),
);

vi.mock('@/app/builder/builder-hooks', () => ({
  useBuilderStateContext: (selector: (state: unknown) => unknown) =>
    selector({
      applyOperation: () => {
        hookState.marksWhenApplied.push(hookState.marks);
      },
      savePendingEdits: () => undefined,
      setVersionChangeMarks: (marks: VersionChangeMarks | null) => {
        hookState.marks = marks;
      },
    }),
}));

vi.mock('@/app/builder/step-settings/step-settings-context', () => ({
  useStepSettingsContext: () => ({
    pieceModel: hookState.currentPiece,
    pieceModelLoading: false,
  }),
}));

vi.mock('@/features/pieces', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/pieces')>()),
  piecesHooks: {
    usePiece: () => ({ pieceModel: hookState.targetPiece, isLoading: false }),
  },
}));

vi.mock('sonner', () => ({ toast: { success: () => undefined } }));

beforeEach(() => {
  applyOperation.mockClear();
  hookState.marks = null;
  hookState.marksWhenApplied = [];
});

describe('changing a step across a minor or major version', () => {
  it('keeps mapped values and the connection, drops removed fields, clears a value that no longer fits and clears the test output', () => {
    const result = changeVersion({
      step: crmAction({ input: CRM_INPUT }),
      from: crmBeforeUpgrade,
      to: crmAfterUpgrade,
    });

    expect(applyOperation.mock.calls).toEqual([
      [
        expect.objectContaining({
          type: FlowOperationType.UPDATE_ACTION,
          request: expect.objectContaining({
            valid: true,
            settings: expect.objectContaining({
              pieceVersion: '2.0.0',
              input: {
                auth: CRM_CONNECTION,
                email: '{{trigger.body.email}}',
                tags: [],
                company_name: '',
              },
            }),
          }),
        }),
      ],
      [
        {
          type: FlowOperationType.UPDATE_SAMPLE_DATA_INFO,
          request: { stepName: 'crm', sampleDataSettings: undefined },
        },
      ],
    ]);
    expect(result.issues).toEqual([
      {
        propertyName: 'tags',
        displayName: 'Tags',
        reason: VersionChangeIssueReason.VALUE_CLEARED,
        expectedKind: ValueKind.LIST,
        previousValue: 'vip',
      },
      {
        propertyName: 'company',
        displayName: 'Company',
        reason: VersionChangeIssueReason.REMOVED,
      },
    ]);
  });

  it('keeps mapped values when going down across a minor version', () => {
    changeVersion({
      step: crmAction({
        pieceVersion: '2.0.0',
        input: { auth: CRM_CONNECTION, email: '{{trigger.body.email}}' },
      }),
      from: crmAfterUpgrade,
      to: crmBeforeUpgrade,
    });

    expect(getSavedStep().settings.input).toEqual({
      auth: CRM_CONNECTION,
      email: '{{trigger.body.email}}',
      tags: '',
      company: '',
    });
  });

  it('keeps mapped values when a version is not semver', () => {
    changeVersion({
      step: crmAction({ pieceVersion: 'dev', input: CRM_INPUT }),
      from: { ...crmBeforeUpgrade, version: 'dev' },
      to: crmAfterUpgrade,
    });

    expect(getSavedStep().settings.input).toMatchObject({
      auth: CRM_CONNECTION,
      email: '{{trigger.body.email}}',
    });
  });

  it('keeps mapped values and the connection of a trigger', () => {
    changeVersion({
      step: crmTrigger({ input: CRM_INPUT }),
      from: crmBeforeUpgrade,
      to: crmAfterUpgrade,
    });

    expect(applyOperation.mock.calls[0][0]).toMatchObject({
      type: FlowOperationType.UPDATE_TRIGGER,
      request: {
        valid: true,
        settings: {
          pieceVersion: '2.0.0',
          input: { auth: CRM_CONNECTION, email: '{{trigger.body.email}}' },
        },
      },
    });
  });
});

describe('a field whose type changed', () => {
  it('keeps the value when it still fits', () => {
    const result = changeVersion({
      step: crmAction({ input: CRM_INPUT }),
      from: crmBeforeUpgrade,
      to: crmPiece({
        version: '2.0.0',
        props: {
          company: Property.LongText({
            displayName: 'Company',
            required: false,
          }),
        },
      }),
    });

    expect(getSavedStep().settings.input.company).toBe(
      '{{trigger.body.company}}',
    );
    expect(result.issues).toContainEqual({
      propertyName: 'company',
      displayName: 'Company',
      reason: VersionChangeIssueReason.TYPE_CHANGED,
    });
  });

  it('keeps a value typed as an expression', () => {
    const result = changeVersion({
      step: crmAction({
        input: CRM_INPUT,
        propertySettings: {
          tags: { type: PropertyExecutionType.DYNAMIC, schema: undefined },
        },
      }),
      from: crmBeforeUpgrade,
      to: crmAfterUpgrade,
    });

    expect(getSavedStep().settings.input.tags).toBe('vip');
    expect(result.issues).toContainEqual({
      propertyName: 'tags',
      displayName: 'Tags',
      reason: VersionChangeIssueReason.TYPE_CHANGED,
    });
  });

  it('keeps a text value when the field became JSON', () => {
    changeVersion({
      step: crmAction({ input: CRM_INPUT }),
      from: crmBeforeUpgrade,
      to: crmPiece({
        version: '2.0.0',
        props: {
          company: Property.Json({ displayName: 'Company', required: false }),
        },
      }),
    });

    expect(getSavedStep().settings.input.company).toBe(
      '{{trigger.body.company}}',
    );
  });

  it('keeps a mapping when the field became a checkbox, and clears plain text when it became a multi-select', () => {
    const result = changeVersion({
      step: crmAction({
        input: {
          ...CRM_INPUT,
          subscribed: '{{trigger.body.subscribed}}',
          lists: 'newsletter',
        },
      }),
      from: crmPiece({
        version: '1.4.0',
        props: {
          subscribed: Property.ShortText({
            displayName: 'Subscribed',
            required: false,
          }),
          lists: Property.ShortText({ displayName: 'Lists', required: false }),
        },
      }),
      to: crmPiece({ version: '2.0.0', props: choiceProps() }),
    });

    const input = getSavedStep().settings.input;
    expect(input.subscribed).toBe('{{trigger.body.subscribed}}');
    expect(input.lists).toEqual([]);
    expect(result.issues).toContainEqual({
      propertyName: 'subscribed',
      displayName: 'Subscribed',
      reason: VersionChangeIssueReason.TYPE_CHANGED,
    });
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        propertyName: 'lists',
        reason: VersionChangeIssueReason.VALUE_CLEARED,
        previousValue: 'newsletter',
      }),
    );
  });

  it('clears a mapping when the field became a list', () => {
    changeVersion({
      step: crmAction({
        input: { ...CRM_INPUT, tags: '{{trigger.body.tags}}' },
      }),
      from: crmBeforeUpgrade,
      to: crmAfterUpgrade,
    });

    expect(getSavedStep().settings.input.tags).toEqual([]);
  });

  it('drops an empty value the new type cannot hold, without listing it', () => {
    const result = changeVersion({
      step: crmAction({ input: { ...CRM_INPUT, metadata: {} } }),
      from: crmPiece({
        version: '1.4.0',
        props: {
          metadata: Property.Object({
            displayName: 'Metadata',
            required: false,
          }),
        },
      }),
      to: crmPiece({
        version: '2.0.0',
        props: {
          metadata: Property.Array({
            displayName: 'Metadata',
            required: false,
          }),
        },
      }),
    });

    expect(getSavedStep().settings.input.metadata).toEqual([]);
    expect(result.issues).not.toContainEqual(
      expect.objectContaining({ propertyName: 'metadata' }),
    );
  });

  it('marks the step invalid when a required value is cleared', () => {
    changeVersion({
      step: crmAction({ input: CRM_INPUT }),
      from: crmBeforeUpgrade,
      to: crmPiece({
        version: '2.0.0',
        props: {
          tags: Property.Array({ displayName: 'Tags', required: true }),
        },
      }),
    });

    const savedStep = getSavedStep();
    expect(savedStep.settings.input.tags).toEqual([]);
    expect(savedStep.valid).toBe(false);
  });
});

describe('a field whose type did not change', () => {
  it('keeps mappings in manual checkbox and multi-select fields', () => {
    const result = changeVersion({
      step: crmAction({
        input: {
          ...CRM_INPUT,
          subscribed: '{{trigger.body.subscribed}}',
          lists: '{{trigger.body.lists}}',
        },
      }),
      from: crmPiece({ version: '1.4.0', props: choiceProps() }),
      to: crmPiece({ version: '2.0.0', props: choiceProps() }),
    });

    const input = getSavedStep().settings.input;
    expect(input.subscribed).toBe('{{trigger.body.subscribed}}');
    expect(input.lists).toBe('{{trigger.body.lists}}');
    expect(result.issues).not.toContainEqual(
      expect.objectContaining({ propertyName: 'subscribed' }),
    );
    expect(result.issues).not.toContainEqual(
      expect.objectContaining({ propertyName: 'lists' }),
    );
  });

  it('warns that a filled dynamic field may lose inner values, and keeps it', () => {
    const body = { data: { email: '{{trigger.body.email}}' } };
    const result = changeVersion({
      step: crmAction({ input: { ...CRM_INPUT, body } }),
      from: crmPiece({ version: '1.4.0', props: { body: dynamicBody() } }),
      to: crmPiece({ version: '2.0.0', props: { body: dynamicBody() } }),
    });

    expect(result.issues).toContainEqual({
      propertyName: 'body',
      displayName: 'Body',
      reason: VersionChangeIssueReason.INNER_FIELDS_MAY_CHANGE,
    });
    expect(getSavedStep().settings.input.body).toEqual(body);
  });

  it('lists a value it clears even when the type stayed the same', () => {
    const tagsWithItems = Property.Array({
      displayName: 'Tags',
      required: false,
      properties: {
        name: Property.ShortText({ displayName: 'Name', required: true }),
      },
    });
    const result = changeVersion({
      step: crmAction({
        input: { ...CRM_INPUT, tags: '{{trigger.body.tags}}' },
        propertySettings: { tags: { type: PropertyExecutionType.DYNAMIC } },
      }),
      from: crmPiece({
        version: '1.4.0',
        props: {
          tags: Property.Array({ displayName: 'Tags', required: false }),
        },
      }),
      to: crmPiece({ version: '2.0.0', props: { tags: tagsWithItems } }),
    });

    expect(result.issues).toContainEqual({
      propertyName: 'tags',
      displayName: 'Tags',
      reason: VersionChangeIssueReason.VALUE_CLEARED,
      expectedKind: ValueKind.OBJECT,
      previousValue: '{{trigger.body.tags}}',
    });
    expect(getSavedStep().settings.input.tags).toEqual({});
  });

  it('clears and lists a dropdown option the new version no longer has, and keeps a mapping', () => {
    const failureMode = (values: string[]) =>
      Property.StaticDropdown({
        displayName: 'On failure',
        required: false,
        options: {
          options: values.map((value) => ({ label: value, value })),
        },
      });
    const result = changeVersion({
      step: crmAction({
        input: {
          ...CRM_INPUT,
          failureMode: 'continue',
          mode: '{{trigger.body.mode}}',
        },
      }),
      from: crmPiece({
        version: '1.4.0',
        props: {
          failureMode: failureMode(['continue', 'stop']),
          mode: failureMode(['fast']),
        },
      }),
      to: crmPiece({
        version: '2.0.0',
        props: {
          failureMode: failureMode(['continue_none', 'retry_all']),
          mode: failureMode(['slow']),
        },
      }),
    });

    expect(result.issues).toContainEqual({
      propertyName: 'failureMode',
      displayName: 'On failure',
      reason: VersionChangeIssueReason.OPTION_REMOVED,
      previousValue: 'continue',
    });
    expect(result.issues).not.toContainEqual(
      expect.objectContaining({ propertyName: 'mode' }),
    );
    const input = getSavedStep().settings.input;
    expect(input.failureMode).toBeNull();
    expect(input.mode).toBe('{{trigger.body.mode}}');
  });

  it('keeps an empty dropdown value without listing it', () => {
    const mode = Property.StaticDropdown({
      displayName: 'Mode',
      required: false,
      options: { options: [{ label: 'Fast', value: 'fast' }] },
    });
    const result = changeVersion({
      step: crmAction({ input: { ...CRM_INPUT, mode: '' } }),
      from: crmPiece({ version: '1.4.0', props: { mode } }),
      to: crmPiece({ version: '2.0.0', props: { mode } }),
    });

    expect(getSavedStep().settings.input.mode).toBe('');
    expect(result.issues).not.toContainEqual(
      expect.objectContaining({ propertyName: 'mode' }),
    );
  });

  it('says what the field expects when a list does not fit an expression-mode multi-select', () => {
    const lists = Property.StaticMultiSelectDropdown({
      displayName: 'Lists',
      required: false,
      options: { options: [{ label: 'Newsletter', value: 'newsletter' }] },
    });
    const result = changeVersion({
      step: crmAction({
        input: { ...CRM_INPUT, lists: ['newsletter'] },
        propertySettings: { lists: { type: PropertyExecutionType.DYNAMIC } },
      }),
      from: crmPiece({ version: '1.4.0', props: { lists } }),
      to: crmPiece({ version: '2.0.0', props: { lists } }),
    });

    expect(result.issues).toContainEqual(
      expect.objectContaining({
        propertyName: 'lists',
        reason: VersionChangeIssueReason.VALUE_CLEARED,
        expectedKind: ValueKind.TEXT,
      }),
    );
  });

  it('shortens a long old value in the list', () => {
    const longValue = 'x'.repeat(200);
    const result = changeVersion({
      step: crmAction({ input: { ...CRM_INPUT, tags: longValue } }),
      from: crmBeforeUpgrade,
      to: crmAfterUpgrade,
    });

    expect(result.issues).toContainEqual(
      expect.objectContaining({
        propertyName: 'tags',
        previousValue: `${'x'.repeat(80)}…`,
      }),
    );
  });

  it('does not warn about an empty dynamic field', () => {
    const result = changeVersion({
      step: crmAction({ input: { ...CRM_INPUT, body: {} } }),
      from: crmPiece({ version: '1.4.0', props: { body: dynamicBody() } }),
      to: crmPiece({ version: '2.0.0', props: { body: dynamicBody() } }),
    });

    expect(result.issues).not.toContainEqual(
      expect.objectContaining({ propertyName: 'body' }),
    );
  });
});

describe('the connection', () => {
  it('is cleared when the new version uses another login type', () => {
    const result = changeVersion({
      step: crmAction({ input: CRM_INPUT }),
      from: crmBeforeUpgrade,
      to: { ...crmAfterUpgrade, auth: OAUTH2_AUTH },
    });

    const savedStep = getSavedStep();
    expect(savedStep.valid).toBe(false);
    expect(savedStep.settings.input).not.toHaveProperty('auth');
    expect(result.issues[0]).toMatchObject({
      propertyName: 'auth',
      reason: VersionChangeIssueReason.CONNECTION_NOT_ACCEPTED,
    });
  });

  it('is kept when written as an expression, even when the login type changes', () => {
    const result = changeVersion({
      step: crmAction({
        input: { ...CRM_INPUT, auth: '{{step_1.connection}}' },
      }),
      from: crmBeforeUpgrade,
      to: { ...crmAfterUpgrade, auth: OAUTH2_AUTH },
    });

    expect(getSavedStep().settings.input.auth).toBe('{{step_1.connection}}');
    expect(result.issues.map((issue) => issue.reason)).not.toContain(
      VersionChangeIssueReason.CONNECTION_NOT_ACCEPTED,
    );
  });
});

describe('the issue list in the dialog', () => {
  it('lists nothing when the version does not have the step under the same name', () => {
    const targetPiece = { ...crmAfterUpgrade, actions: {} };
    const step = crmAction({ input: CRM_INPUT });

    expect(
      changeVersionUtils.hasActionOrTrigger({ piece: targetPiece, step }),
    ).toBe(false);
    expect(
      changeVersionUtils.getVersionChangeIssues({
        step,
        currentPiece: crmBeforeUpgrade,
        targetPiece,
        currentVersion: '1.4.0',
        targetVersion: '2.0.0',
      }),
    ).toEqual([]);
  });

  it('groups fields by reason, connection first, and keeps one line per cleared value', () => {
    const groups = versionChangeIssues.groupIssues([
      {
        propertyName: 'body',
        displayName: 'Body',
        reason: VersionChangeIssueReason.INNER_FIELDS_MAY_CHANGE,
      },
      {
        propertyName: 'proxy',
        displayName: 'Use proxy',
        reason: VersionChangeIssueReason.REMOVED,
      },
      {
        propertyName: 'tags',
        displayName: 'Tags',
        reason: VersionChangeIssueReason.VALUE_CLEARED,
        expectedKind: ValueKind.LIST,
        previousValue: 'a',
      },
      {
        propertyName: 'redirects',
        displayName: 'Follow redirects',
        reason: VersionChangeIssueReason.REMOVED,
      },
      {
        propertyName: 'auth',
        displayName: 'Connection',
        reason: VersionChangeIssueReason.CONNECTION_NOT_ACCEPTED,
      },
    ]);

    expect(
      groups.map((group) => ({
        reason: group.reason,
        grouped: group.heading !== null,
        fields: group.issues.map((issue) => issue.propertyName),
      })),
    ).toEqual([
      {
        reason: VersionChangeIssueReason.CONNECTION_NOT_ACCEPTED,
        grouped: false,
        fields: ['auth'],
      },
      {
        reason: VersionChangeIssueReason.VALUE_CLEARED,
        grouped: false,
        fields: ['tags'],
      },
      {
        reason: VersionChangeIssueReason.REMOVED,
        grouped: true,
        fields: ['proxy', 'redirects'],
      },
      {
        reason: VersionChangeIssueReason.INNER_FIELDS_MAY_CHANGE,
        grouped: true,
        fields: ['body'],
      },
    ]);
  });
});

describe('applying from the dialog', () => {
  it('saves the notes before the step changes, so the reloaded fields see them', async () => {
    hookState.currentPiece = crmBeforeUpgrade;
    hookState.targetPiece = crmAfterUpgrade;
    const onSuccess = vi.fn();
    const queryClient = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);
    const { result } = renderHook(
      () =>
        useVersionChange({
          step: crmAction({ input: CRM_INPUT }),
          currentVersion: '1.4.0',
          targetVersion: '2.0.0',
          otherSteps: [],
          onSuccess,
          onError: () => undefined,
        }),
      { wrapper },
    );

    act(() => result.current.applyVersionChange());
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());

    expect(hookState.marksWhenApplied.length).toBeGreaterThan(0);
    hookState.marksWhenApplied.forEach((marks) =>
      expect(marks).toEqual({
        stepName: 'crm',
        issues: result.current.issues,
      }),
    );
    expect(result.current.issues).not.toEqual([]);
  });
});

function changeVersion({
  step,
  from,
  to,
}: {
  step: PieceAction | PieceTrigger;
  from: PieceMetadataModel;
  to: PieceMetadataModel;
}) {
  return changeVersionUtils.applyPieceVersionChange({
    step,
    currentPiece: from,
    targetPiece: to,
    currentVersion: from.version,
    targetVersion: to.version,
    applyOperation,
  });
}

function getSavedStep() {
  const operation = applyOperation.mock.calls[0][0];
  if (
    operation.type !== FlowOperationType.UPDATE_ACTION ||
    operation.request.type !== FlowActionType.PIECE
  ) {
    throw new Error(`expected a piece UPDATE_ACTION, got ${operation.type}`);
  }
  return operation.request;
}

function crmAction({
  pieceVersion = '1.4.0',
  input,
  propertySettings = {},
}: {
  pieceVersion?: string;
  input: Record<string, unknown>;
  propertySettings?: Record<string, PropertySettings>;
}): PieceAction {
  return {
    name: 'crm',
    valid: true,
    displayName: 'Create contact',
    lastUpdatedDate: '2026-01-01T00:00:00.000Z',
    type: FlowActionType.PIECE,
    settings: {
      pieceName: CRM,
      pieceVersion,
      actionName: 'create_contact',
      input,
      propertySettings,
      errorHandlingOptions: {},
    },
  };
}

function crmTrigger({
  input,
}: {
  input: Record<string, unknown>;
}): PieceTrigger {
  return {
    name: 'trigger',
    valid: true,
    displayName: 'New contact',
    lastUpdatedDate: '2026-01-01T00:00:00.000Z',
    type: FlowTriggerType.PIECE,
    settings: {
      pieceName: CRM,
      pieceVersion: '1.4.0',
      triggerName: 'new_contact',
      input,
      propertySettings: {},
    },
  };
}

function crmPiece({
  version,
  props,
}: {
  version: string;
  props: PiecePropertyMap;
}): PieceMetadataModel {
  const propsWithEmail = {
    email: Property.ShortText({ displayName: 'Email', required: true }),
    ...props,
  };
  return {
    name: CRM,
    displayName: 'Acme CRM',
    logoUrl: '',
    description: '',
    authors: [],
    version,
    auth: API_KEY_AUTH,
    actions: {
      create_contact: {
        name: 'create_contact',
        displayName: 'Create contact',
        description: '',
        props: propsWithEmail,
        requireAuth: true,
      },
    },
    triggers: {
      new_contact: {
        name: 'new_contact',
        displayName: 'New contact',
        description: '',
        props: propsWithEmail,
        requireAuth: true,
        type: TriggerBase.shape.type.def.entries.POLLING,
        sampleData: {},
        testStrategy: TriggerBase.shape.testStrategy.def.entries.TEST_FUNCTION,
      },
    },
    contextInfo: undefined,
    projectUsage: 0,
    pieceType: PieceMetadataModel.shape.pieceType.def.entries.OFFICIAL,
    packageType: PieceMetadataModel.shape.packageType.def.entries.REGISTRY,
  };
}

function choiceProps(): PiecePropertyMap {
  return {
    subscribed: Property.Checkbox({
      displayName: 'Subscribed',
      required: false,
    }),
    lists: Property.StaticMultiSelectDropdown({
      displayName: 'Lists',
      required: false,
      options: { options: [{ label: 'Newsletter', value: 'newsletter' }] },
    }),
  };
}

function dynamicBody() {
  return Property.DynamicProperties({
    displayName: 'Body',
    required: false,
    refreshers: [],
    auth: PieceAuth.None(),
    props: async () => ({}),
  });
}

const CRM = '@acme/piece-crm';
const CRM_CONNECTION = "{{connections['acme-key']}}";
const CRM_INPUT = {
  auth: CRM_CONNECTION,
  email: '{{trigger.body.email}}',
  tags: 'vip',
  company: '{{trigger.body.company}}',
};
const API_KEY_AUTH = PieceAuth.SecretText({
  displayName: 'API key',
  required: true,
});
const OAUTH2_AUTH = PieceAuth.OAuth2({
  displayName: 'Acme',
  required: true,
  authUrl: 'https://acme.example/oauth/authorize',
  tokenUrl: 'https://acme.example/oauth/token',
  scope: [],
});
const crmBeforeUpgrade = crmPiece({
  version: '1.4.0',
  props: {
    tags: Property.ShortText({ displayName: 'Tags', required: false }),
    company: Property.ShortText({ displayName: 'Company', required: false }),
  },
});
const crmAfterUpgrade = crmPiece({
  version: '2.0.0',
  props: {
    tags: Property.Array({ displayName: 'Tags', required: false }),
    company_name: Property.ShortText({
      displayName: 'Company name',
      required: false,
    }),
  },
});
