import {
  ColorName,
  FlowOperationStatus,
  FlowStatus,
  FlowTriggerType,
  FlowVersionState,
  PiecesFilterType,
  PopulatedFlow,
  ProjectType,
  ProjectWithLimits,
  Table,
} from '@activepieces/shared';

import { AllItemsEntry } from '@/features/all-items/lib/all-items-entries';

function flowEntry({
  id,
  name = id,
  projectId = 'p1',
  created = DAY_1,
  updated = DAY_1,
  status = FlowStatus.DISABLED,
  publishedVersionId = null,
}: {
  id: string;
  name?: string;
  projectId?: string;
  created?: string;
  updated?: string;
  status?: FlowStatus;
  publishedVersionId?: string | null;
}): AllItemsEntry {
  return {
    kind: 'flow',
    item: {
      flow: flow({
        id,
        name,
        projectId,
        created,
        updated,
        status,
        publishedVersionId,
      }),
      project: project(projectId),
    },
  };
}

function tableEntry({
  id,
  projectId = 'p1',
}: {
  id: string;
  projectId?: string;
}): AllItemsEntry {
  const table: Table = {
    id,
    created: DAY_1,
    updated: DAY_1,
    name: id,
    folderId: null,
    projectId,
    externalId: id,
    status: null,
    trigger: null,
  };
  return { kind: 'table', item: { table, project: project(projectId) } };
}

function flow({
  id,
  name,
  projectId,
  created,
  updated,
  status,
  publishedVersionId,
}: {
  id: string;
  name: string;
  projectId: string;
  created: string;
  updated: string;
  status: FlowStatus;
  publishedVersionId: string | null;
}): PopulatedFlow {
  return {
    id,
    created,
    updated,
    projectId,
    externalId: id,
    ownerId: null,
    folderId: null,
    status,
    publishedVersionId,
    metadata: null,
    operationStatus: FlowOperationStatus.NONE,
    timeSavedPerRun: null,
    templateId: null,
    createdBy: null,
    workerGroupId: null,
    version: {
      id: `${id}-version`,
      created,
      updated,
      flowId: id,
      displayName: name,
      trigger: {
        name: 'trigger',
        valid: false,
        displayName: 'Select Trigger',
        type: FlowTriggerType.EMPTY,
        settings: {},
        lastUpdatedDate: created,
      },
      updatedBy: null,
      valid: false,
      schemaVersion: null,
      agentIds: [],
      state: FlowVersionState.DRAFT,
      connectionIds: [],
      backupFiles: null,
      notes: [],
    },
  };
}

function project(id: string): ProjectWithLimits {
  return {
    id,
    created: DAY_1,
    updated: DAY_1,
    ownerId: 'owner',
    displayName: id,
    platformId: 'platform',
    maxConcurrentJobs: null,
    type: ProjectType.TEAM,
    icon: { color: ColorName.BLUE },
    externalId: null,
    releasesEnabled: false,
    notifyFlowOwnerOnFailure: false,
    metadata: null,
    poolId: null,
    pieceSetId: null,
    workerGroupId: null,
    executionDataRetentionDays: null,
    sensitive: false,
    isDefault: false,
    plan: {
      id: `${id}-plan`,
      created: DAY_1,
      updated: DAY_1,
      projectId: id,
      locked: false,
      name: 'plan',
      piecesFilterType: PiecesFilterType.NONE,
      pieces: [],
      activeFlowsLimit: null,
    },
    analytics: {
      totalUsers: 0,
      activeUsers: 0,
      totalFlows: 0,
      activeFlows: 0,
      lastFlowUpdated: null,
    },
  };
}

export const DAY_1 = '2026-01-01T00:00:00.000Z';
export const DAY_2 = '2026-01-02T00:00:00.000Z';
export const DAY_3 = '2026-01-03T00:00:00.000Z';

export const allItemsFixtures = { flowEntry, tableEntry, project };
