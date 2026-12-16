// @vitest-environment jsdom
import {
  PieceAuth,
  PieceMetadataModel,
  PiecePropertyMap,
  Property,
  TriggerBase,
} from '@activepieces/pieces-framework';
import {
  EmptyTrigger,
  FlowAction,
  FlowActionType,
  FlowOperationRequest,
  FlowOperationType,
  FlowTriggerType,
  FlowVersion,
  FlowVersionState,
  LoopOnItemsAction,
  PieceAction,
  PieceTrigger,
  PropertyExecutionType,
} from '@activepieces/shared';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  changeVersionUtils,
  VersionChangeIssueReason,
} from '@/app/builder/step-settings/update-piece-version-dialog/update-piece-version-utils';
import { ValueKind } from '@/features/pieces';

vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));

const createPieceAction = ({
  name,
  pieceName,
  pieceVersion,
  nextAction,
  actionName = 'send_request',
}: {
  name: string;
  pieceName: string;
  pieceVersion: string;
  nextAction?: FlowAction;
  actionName?: string;
}): PieceAction => ({
  name,
  valid: true,
  displayName: name,
  lastUpdatedDate: '2026-01-01T00:00:00.000Z',
  type: FlowActionType.PIECE,
  settings: {
    pieceName,
    pieceVersion,
    actionName,
    input: {},
    propertySettings: {},
    errorHandlingOptions: {},
  },
  nextAction,
});

const createLoopAction = ({
  name,
  firstLoopAction,
  nextAction,
}: {
  name: string;
  firstLoopAction?: FlowAction;
  nextAction?: FlowAction;
}): LoopOnItemsAction => ({
  name,
  valid: true,
  displayName: name,
  lastUpdatedDate: '2026-01-01T00:00:00.000Z',
  type: FlowActionType.LOOP_ON_ITEMS,
  settings: { items: '{{ trigger.rows }}' },
  firstLoopAction,
  nextAction,
});

const createFlowVersion = (firstAction: FlowAction): FlowVersion => {
  const trigger: EmptyTrigger = {
    name: 'trigger',
    valid: false,
    displayName: 'Select Trigger',
    type: FlowTriggerType.EMPTY,
    settings: {},
    lastUpdatedDate: '2026-01-01T00:00:00.000Z',
    nextAction: firstAction,
  };
  return {
    id: 'version-id',
    created: '2026-01-01T00:00:00.000Z',
    updated: '2026-01-01T00:00:00.000Z',
    flowId: 'flow-id',
    displayName: 'Test flow',
    trigger,
    updatedBy: null,
    valid: false,
    schemaVersion: null,
    agentIds: [],
    state: FlowVersionState.DRAFT,
    connectionIds: [],
    backupFiles: null,
    notes: [],
  };
};

const HTTP = '@activepieces/piece-http';

describe('getOtherStepsToUpdate', () => {
  const nestedHttp = createPieceAction({
    name: 'http_5',
    pieceName: HTTP,
    pieceVersion: '0.9.2',
  });
  const loop = createLoopAction({ name: 'loop', firstLoopAction: nestedHttp });
  const gmail = createPieceAction({
    name: 'gmail',
    pieceName: '@activepieces/piece-gmail',
    pieceVersion: '0.9.1',
    nextAction: loop,
  });
  const alreadyOnTarget = createPieceAction({
    name: 'http_4',
    pieceName: HTTP,
    pieceVersion: '0.9.4',
    nextAction: gmail,
  });
  const olderMinor = createPieceAction({
    name: 'http_3',
    pieceName: HTTP,
    pieceVersion: '0.8.0',
    nextAction: alreadyOnTarget,
  });
  const samePatchLine = createPieceAction({
    name: 'http_2',
    pieceName: HTTP,
    pieceVersion: '~0.9.1',
    nextAction: olderMinor,
  });
  const selected = createPieceAction({
    name: 'http_1',
    pieceName: HTTP,
    pieceVersion: '0.9.1',
    nextAction: samePatchLine,
  });
  const flowVersion = createFlowVersion(selected);

  it('returns only other steps of the same piece that a patch upgrade reaches', () => {
    const steps = changeVersionUtils.getOtherStepsToUpdate({
      flowVersion,
      step: selected,
      targetVersion: '0.9.4',
    });
    expect(steps.map((step) => step.name)).toEqual(['http_2', 'http_5']);
  });

  it('returns nothing when the target is not a valid version', () => {
    const steps = changeVersionUtils.getOtherStepsToUpdate({
      flowVersion,
      step: selected,
      targetVersion: 'latest',
    });
    expect(steps).toEqual([]);
  });
});

describe('getLatestVersion', () => {
  it('returns the newer version', () => {
    expect(
      changeVersionUtils.getLatestVersion({
        currentVersion: '0.9.1',
        versions: [{ version: '0.9.4' }],
      }),
    ).toBe('0.9.4');
  });

  it('returns undefined when the current version is the newest', () => {
    expect(
      changeVersionUtils.getLatestVersion({
        currentVersion: '0.9.4',
        versions: [{ version: '0.9.4' }],
      }),
    ).toBeUndefined();
  });

  it('returns undefined instead of throwing on an invalid version', () => {
    expect(
      changeVersionUtils.getLatestVersion({
        currentVersion: 'not-a-version',
        versions: [{ version: '0.9.4' }],
      }),
    ).toBeUndefined();
  });
});

describe('applyPieceVersionChange', () => {
  const applyOperation = vi.fn<(operation: FlowOperationRequest) => void>();

  beforeEach(() => {
    applyOperation.mockClear();
  });

  it('updates the other steps and skips a step whose action is missing', () => {
    const result = changeVersionUtils.applyPieceVersionChange({
      step: createPieceAction({
        name: 'http_1',
        pieceName: HTTP,
        pieceVersion: '0.9.1',
      }),
      piece: httpPieceWithSendRequest,
      currentPiece: httpPieceWithSendRequest,
      targetVersion: '0.9.4',
      currentVersion: '0.9.1',
      applyOperation,
      otherSteps: [
        createPieceAction({
          name: 'http_2',
          pieceName: HTTP,
          pieceVersion: '~0.9.2',
        }),
        createPieceAction({
          name: 'http_3',
          pieceName: HTTP,
          pieceVersion: '0.9.1',
          actionName: 'removed_action',
        }),
      ],
    });

    expect(result).toEqual({ updatedCount: 2, skippedCount: 1, issues: [] });
    expect(applyOperation.mock.calls).toEqual([
      [patchUpdateOf('http_1')],
      [patchUpdateOf('http_2')],
    ]);
  });

  it('changes no step when the selected step has no action in the target version', () => {
    expect(() =>
      changeVersionUtils.applyPieceVersionChange({
        step: createPieceAction({
          name: 'http_1',
          pieceName: HTTP,
          pieceVersion: '0.9.1',
          actionName: 'removed_action',
        }),
        piece: httpPieceWithSendRequest,
        currentPiece: httpPieceWithSendRequest,
        targetVersion: '0.9.4',
        currentVersion: '0.9.1',
        applyOperation,
        otherSteps: [
          createPieceAction({
            name: 'http_2',
            pieceName: HTTP,
            pieceVersion: '0.9.2',
          }),
        ],
      }),
    ).toThrow();
    expect(applyOperation).not.toHaveBeenCalled();
  });
});

describe('showUpdateResult', () => {
  beforeEach(() => {
    vi.mocked(toast.success).mockClear();
  });

  it('shows the result only after the saves finish', async () => {
    const save = createDeferredSave();
    changeVersionUtils.showUpdateResult({
      updatedCount: 2,
      skippedCount: 0,
      savePendingEdits: () => save.promise,
    });

    await settle();
    expect(toast.success).not.toHaveBeenCalled();

    save.finish();
    await settle();
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it('shows no result when a save fails', async () => {
    changeVersionUtils.showUpdateResult({
      updatedCount: 2,
      skippedCount: 1,
      savePendingEdits: () => Promise.reject(new Error('save failed')),
    });

    await settle();
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe('applyPieceVersionChange across a minor or major version', () => {
  const applyOperation = vi.fn<(operation: FlowOperationRequest) => void>();

  beforeEach(() => {
    applyOperation.mockClear();
  });

  it('keeps mapped values and the connection, drops removed fields, clears a value that no longer fits and clears the test output', () => {
    const result = changeVersionUtils.applyPieceVersionChange({
      step: createCrmAction({ input: CRM_INPUT }),
      piece: crmV2,
      currentPiece: crmV1,
      targetVersion: '2.0.0',
      currentVersion: '1.4.0',
      applyOperation,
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

  it('keeps a value whose type changed when it still fits', () => {
    const result = changeVersionUtils.applyPieceVersionChange({
      step: createCrmAction({ input: CRM_INPUT }),
      piece: crmV2WithLongTextCompany,
      currentPiece: crmV1,
      targetVersion: '2.0.0',
      currentVersion: '1.4.0',
      applyOperation,
    });

    expect(updatedStepRequest(applyOperation).settings.input.company).toBe(
      '{{trigger.body.company}}',
    );
    expect(result.issues).toContainEqual({
      propertyName: 'company',
      displayName: 'Company',
      reason: VersionChangeIssueReason.TYPE_CHANGED,
    });
  });

  it('keeps a value typed as an expression in a field whose type changed', () => {
    const step = createCrmAction({ input: CRM_INPUT });
    const result = changeVersionUtils.applyPieceVersionChange({
      step: {
        ...step,
        settings: {
          ...step.settings,
          propertySettings: {
            tags: { type: PropertyExecutionType.DYNAMIC, schema: undefined },
          },
        },
      },
      piece: crmV2,
      currentPiece: crmV1,
      targetVersion: '2.0.0',
      currentVersion: '1.4.0',
      applyOperation,
    });

    expect(updatedStepRequest(applyOperation).settings.input.tags).toBe('vip');
    expect(result.issues).toContainEqual({
      propertyName: 'tags',
      displayName: 'Tags',
      reason: VersionChangeIssueReason.TYPE_CHANGED,
    });
  });

  it('keeps a text value in a field that became JSON', () => {
    changeVersionUtils.applyPieceVersionChange({
      step: createCrmAction({ input: CRM_INPUT }),
      piece: crmV2WithJsonCompany,
      currentPiece: crmV1,
      targetVersion: '2.0.0',
      currentVersion: '1.4.0',
      applyOperation,
    });

    expect(updatedStepRequest(applyOperation).settings.input.company).toBe(
      '{{trigger.body.company}}',
    );
  });

  it('warns that a filled dynamic field may lose inner values, and keeps it', () => {
    const body = { data: { email: '{{trigger.body.email}}' } };
    const result = changeVersionUtils.applyPieceVersionChange({
      step: createCrmAction({ input: { ...CRM_INPUT, body } }),
      piece: crmV2WithBody,
      currentPiece: crmV1WithBody,
      targetVersion: '2.0.0',
      currentVersion: '1.4.0',
      applyOperation,
    });

    expect(result.issues).toContainEqual({
      propertyName: 'body',
      displayName: 'Body',
      reason: VersionChangeIssueReason.INNER_FIELDS_MAY_CHANGE,
    });
    expect(updatedStepRequest(applyOperation).settings.input.body).toEqual(
      body,
    );
  });

  it('does not warn about an empty dynamic field', () => {
    const result = changeVersionUtils.applyPieceVersionChange({
      step: createCrmAction({ input: { ...CRM_INPUT, body: {} } }),
      piece: crmV2WithBody,
      currentPiece: crmV1WithBody,
      targetVersion: '2.0.0',
      currentVersion: '1.4.0',
      applyOperation,
    });

    expect(result.issues).not.toContainEqual(
      expect.objectContaining({ propertyName: 'body' }),
    );
  });

  it('keeps mappings in manual checkbox and multi-select fields that did not change type', () => {
    const result = changeVersionUtils.applyPieceVersionChange({
      step: createCrmAction({
        input: {
          ...CRM_INPUT,
          subscribed: '{{trigger.body.subscribed}}',
          lists: '{{trigger.body.lists}}',
        },
      }),
      piece: crmV2WithChoices,
      currentPiece: crmV1WithChoices,
      targetVersion: '2.0.0',
      currentVersion: '1.4.0',
      applyOperation,
    });

    const input = updatedStepRequest(applyOperation).settings.input;
    expect(input.subscribed).toBe('{{trigger.body.subscribed}}');
    expect(input.lists).toBe('{{trigger.body.lists}}');
    expect(result.issues).not.toContainEqual(
      expect.objectContaining({ propertyName: 'subscribed' }),
    );
    expect(result.issues).not.toContainEqual(
      expect.objectContaining({ propertyName: 'lists' }),
    );
  });

  it('keeps a mapping in a field that became a checkbox, and clears plain text', () => {
    const result = changeVersionUtils.applyPieceVersionChange({
      step: createCrmAction({
        input: {
          ...CRM_INPUT,
          subscribed: '{{trigger.body.subscribed}}',
          lists: 'newsletter',
        },
      }),
      piece: crmV2WithChoices,
      currentPiece: crmV1WithTextChoices,
      targetVersion: '2.0.0',
      currentVersion: '1.4.0',
      applyOperation,
    });

    const input = updatedStepRequest(applyOperation).settings.input;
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

  it('clears a mapping in a field that became a list', () => {
    changeVersionUtils.applyPieceVersionChange({
      step: createCrmAction({
        input: { ...CRM_INPUT, tags: '{{trigger.body.tags}}' },
      }),
      piece: crmV2,
      currentPiece: crmV1,
      targetVersion: '2.0.0',
      currentVersion: '1.4.0',
      applyOperation,
    });

    expect(updatedStepRequest(applyOperation).settings.input.tags).toEqual([]);
  });

  it('drops an empty value the new field type cannot hold, without listing it', () => {
    const result = changeVersionUtils.applyPieceVersionChange({
      step: createCrmAction({ input: { ...CRM_INPUT, metadata: {} } }),
      piece: crmV2WithListMetadata,
      currentPiece: crmV1WithObjectMetadata,
      targetVersion: '2.0.0',
      currentVersion: '1.4.0',
      applyOperation,
    });

    expect(updatedStepRequest(applyOperation).settings.input.metadata).toEqual(
      [],
    );
    expect(result.issues).not.toContainEqual(
      expect.objectContaining({ propertyName: 'metadata' }),
    );
  });

  it('marks the step invalid when a required value is cleared', () => {
    changeVersionUtils.applyPieceVersionChange({
      step: createCrmAction({ input: CRM_INPUT }),
      piece: crmV2WithRequiredTags,
      currentPiece: crmV1,
      targetVersion: '2.0.0',
      currentVersion: '1.4.0',
      applyOperation,
    });

    const request = updatedStepRequest(applyOperation);
    expect(request.settings.input.tags).toEqual([]);
    expect(request.valid).toBe(false);
  });

  it('clears the connection when the new version uses another login type', () => {
    const result = changeVersionUtils.applyPieceVersionChange({
      step: createCrmAction({ input: CRM_INPUT }),
      piece: crmV2WithOAuth2,
      currentPiece: crmV1,
      targetVersion: '2.0.0',
      currentVersion: '1.4.0',
      applyOperation,
    });

    const request = updatedStepRequest(applyOperation);
    expect(request.valid).toBe(false);
    expect(request.settings.input).not.toHaveProperty('auth');
    expect(result.issues[0]).toMatchObject({
      propertyName: 'auth',
      reason: VersionChangeIssueReason.CONNECTION_NOT_ACCEPTED,
    });
  });

  it('keeps a connection written as an expression even when the login type changes', () => {
    const result = changeVersionUtils.applyPieceVersionChange({
      step: createCrmAction({
        input: { ...CRM_INPUT, auth: '{{step_1.connection}}' },
      }),
      piece: crmV2WithOAuth2,
      currentPiece: crmV1,
      targetVersion: '2.0.0',
      currentVersion: '1.4.0',
      applyOperation,
    });

    expect(updatedStepRequest(applyOperation).settings.input.auth).toBe(
      '{{step_1.connection}}',
    );
    expect(result.issues.map((issue) => issue.reason)).not.toContain(
      VersionChangeIssueReason.CONNECTION_NOT_ACCEPTED,
    );
  });

  it('keeps mapped values when going down across a minor version', () => {
    changeVersionUtils.applyPieceVersionChange({
      step: createCrmAction({
        pieceVersion: '2.0.0',
        input: { auth: CRM_CONNECTION, email: '{{trigger.body.email}}' },
      }),
      piece: crmV1,
      currentPiece: crmV2,
      targetVersion: '1.4.0',
      currentVersion: '2.0.0',
      applyOperation,
    });

    expect(updatedStepRequest(applyOperation).settings.input).toEqual({
      auth: CRM_CONNECTION,
      email: '{{trigger.body.email}}',
      tags: '',
      company: '',
    });
  });

  it('keeps mapped values when a version is not semver', () => {
    changeVersionUtils.applyPieceVersionChange({
      step: createCrmAction({ pieceVersion: 'dev', input: CRM_INPUT }),
      piece: crmV2,
      currentPiece: crmV1,
      targetVersion: '2.0.0',
      currentVersion: 'dev',
      applyOperation,
    });

    expect(updatedStepRequest(applyOperation).settings.input).toMatchObject({
      auth: CRM_CONNECTION,
      email: '{{trigger.body.email}}',
    });
  });

  it('keeps mapped values and the connection of a trigger', () => {
    changeVersionUtils.applyPieceVersionChange({
      step: createCrmTrigger({ input: CRM_INPUT }),
      piece: crmV2,
      currentPiece: crmV1,
      targetVersion: '2.0.0',
      currentVersion: '1.4.0',
      applyOperation,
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

function updatedStepRequest(
  applyOperation: ReturnType<
    typeof vi.fn<(operation: FlowOperationRequest) => void>
  >,
) {
  const operation = applyOperation.mock.calls[0][0];
  if (
    operation.type !== FlowOperationType.UPDATE_ACTION ||
    operation.request.type !== FlowActionType.PIECE
  ) {
    throw new Error(`expected a piece UPDATE_ACTION, got ${operation.type}`);
  }
  return operation.request;
}

function createCrmAction({
  pieceVersion = '1.4.0',
  input,
}: {
  pieceVersion?: string;
  input: Record<string, unknown>;
}): PieceAction {
  return {
    ...createPieceAction({ name: 'crm', pieceName: CRM, pieceVersion }),
    settings: {
      pieceName: CRM,
      pieceVersion,
      actionName: 'create_contact',
      input,
      propertySettings: {},
      errorHandlingOptions: {},
    },
  };
}

function createCrmTrigger({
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

function createCrmPiece({
  version,
  auth,
  props,
}: {
  version: string;
  auth: PieceMetadataModel['auth'];
  props: PiecePropertyMap;
}): PieceMetadataModel {
  return {
    ...httpPieceWithSendRequest,
    name: CRM,
    displayName: 'Acme CRM',
    version,
    auth,
    actions: {
      create_contact: {
        name: 'create_contact',
        displayName: 'Create contact',
        description: '',
        props,
        requireAuth: true,
      },
    },
    triggers: {
      new_contact: {
        name: 'new_contact',
        displayName: 'New contact',
        description: '',
        props,
        requireAuth: true,
        type: TriggerBase.shape.type.def.entries.POLLING,
        sampleData: {},
        testStrategy: TriggerBase.shape.testStrategy.def.entries.TEST_FUNCTION,
      },
    },
  };
}

function patchUpdateOf(stepName: string) {
  return expect.objectContaining({
    type: FlowOperationType.UPDATE_ACTION,
    request: expect.objectContaining({
      name: stepName,
      settings: expect.objectContaining({ pieceVersion: '0.9.4' }),
    }),
  });
}

function createDeferredSave() {
  let resolveSave: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    resolveSave = resolve;
  });
  return { promise, finish: () => resolveSave() };
}

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

const httpPieceWithSendRequest: PieceMetadataModel = {
  name: HTTP,
  displayName: 'HTTP',
  logoUrl: '',
  description: '',
  authors: [],
  version: '0.9.4',
  actions: {
    send_request: {
      name: 'send_request',
      displayName: 'Send HTTP request',
      description: '',
      props: {},
      requireAuth: false,
    },
  },
  triggers: {},
  contextInfo: undefined,
  projectUsage: 0,
  pieceType: PieceMetadataModel.shape.pieceType.def.entries.OFFICIAL,
  packageType: PieceMetadataModel.shape.packageType.def.entries.REGISTRY,
};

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
const crmV1 = createCrmPiece({
  version: '1.4.0',
  auth: API_KEY_AUTH,
  props: {
    email: Property.ShortText({ displayName: 'Email', required: true }),
    tags: Property.ShortText({ displayName: 'Tags', required: false }),
    company: Property.ShortText({ displayName: 'Company', required: false }),
  },
});
const crmV2 = createCrmPiece({
  version: '2.0.0',
  auth: API_KEY_AUTH,
  props: {
    email: Property.ShortText({ displayName: 'Email', required: true }),
    tags: Property.Array({ displayName: 'Tags', required: false }),
    company_name: Property.ShortText({
      displayName: 'Company name',
      required: false,
    }),
  },
});
const crmV2WithLongTextCompany = createCrmPiece({
  version: '2.0.0',
  auth: API_KEY_AUTH,
  props: {
    email: Property.ShortText({ displayName: 'Email', required: true }),
    company: Property.LongText({ displayName: 'Company', required: false }),
  },
});
const crmV2WithJsonCompany = createCrmPiece({
  version: '2.0.0',
  auth: API_KEY_AUTH,
  props: {
    email: Property.ShortText({ displayName: 'Email', required: true }),
    company: Property.Json({ displayName: 'Company', required: false }),
  },
});
const crmV1WithBody = createCrmPiece({
  version: '1.4.0',
  auth: API_KEY_AUTH,
  props: {
    email: Property.ShortText({ displayName: 'Email', required: true }),
    body: Property.DynamicProperties({
      displayName: 'Body',
      required: false,
      refreshers: [],
      auth: PieceAuth.None(),
      props: async () => ({}),
    }),
  },
});
const crmV2WithBody = createCrmPiece({
  version: '2.0.0',
  auth: API_KEY_AUTH,
  props: {
    email: Property.ShortText({ displayName: 'Email', required: true }),
    body: Property.DynamicProperties({
      displayName: 'Body',
      required: false,
      refreshers: [],
      auth: PieceAuth.None(),
      props: async () => ({}),
    }),
  },
});
const crmV1WithTextChoices = createCrmPiece({
  version: '1.4.0',
  auth: API_KEY_AUTH,
  props: {
    email: Property.ShortText({ displayName: 'Email', required: true }),
    subscribed: Property.ShortText({
      displayName: 'Subscribed',
      required: false,
    }),
    lists: Property.ShortText({ displayName: 'Lists', required: false }),
  },
});
const crmV1WithChoices = createCrmPiece({
  version: '1.4.0',
  auth: API_KEY_AUTH,
  props: {
    email: Property.ShortText({ displayName: 'Email', required: true }),
    subscribed: Property.Checkbox({
      displayName: 'Subscribed',
      required: false,
    }),
    lists: Property.StaticMultiSelectDropdown({
      displayName: 'Lists',
      required: false,
      options: { options: [{ label: 'Newsletter', value: 'newsletter' }] },
    }),
  },
});
const crmV2WithChoices = createCrmPiece({
  version: '2.0.0',
  auth: API_KEY_AUTH,
  props: {
    email: Property.ShortText({ displayName: 'Email', required: true }),
    subscribed: Property.Checkbox({
      displayName: 'Subscribed',
      required: false,
    }),
    lists: Property.StaticMultiSelectDropdown({
      displayName: 'Lists',
      required: false,
      options: { options: [{ label: 'Newsletter', value: 'newsletter' }] },
    }),
  },
});
const crmV1WithObjectMetadata = createCrmPiece({
  version: '1.4.0',
  auth: API_KEY_AUTH,
  props: {
    email: Property.ShortText({ displayName: 'Email', required: true }),
    metadata: Property.Object({ displayName: 'Metadata', required: false }),
  },
});
const crmV2WithListMetadata = createCrmPiece({
  version: '2.0.0',
  auth: API_KEY_AUTH,
  props: {
    email: Property.ShortText({ displayName: 'Email', required: true }),
    metadata: Property.Array({ displayName: 'Metadata', required: false }),
  },
});
const crmV2WithRequiredTags = createCrmPiece({
  version: '2.0.0',
  auth: API_KEY_AUTH,
  props: {
    email: Property.ShortText({ displayName: 'Email', required: true }),
    tags: Property.Array({ displayName: 'Tags', required: true }),
  },
});
const crmV2WithOAuth2: PieceMetadataModel = {
  ...crmV2,
  auth: PieceAuth.OAuth2({
    displayName: 'Acme',
    required: true,
    authUrl: 'https://acme.example/oauth/authorize',
    tokenUrl: 'https://acme.example/oauth/token',
    scope: [],
  }),
};
