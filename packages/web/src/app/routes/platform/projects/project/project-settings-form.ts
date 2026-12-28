import { formErrors, isNil, tryCatch } from '@activepieces/core-utils';
import {
  AppConnectionWithoutSensitiveData,
  PieceSet,
  ProjectWithLimits,
  UpdateProjectPlatformRequest,
} from '@activepieces/shared';
import { QueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { FieldNamesMarkedBoolean } from 'react-hook-form';

import { globalConnectionsQueries } from '@/features/connections';
import { pieceSetKeys, pieceSetsApi } from '@/features/piece-sets';
import { pieceCacheUtils } from '@/features/pieces';
import { projectCollectionUtils } from '@/features/projects';
import { api } from '@/lib/api';

import { workerGroupsApi } from '../../infra/workers/worker-groups/api';

import { platformProjectQueries } from './platform-project-queries';

export const projectSettingsForm = {
  toValues({
    project,
    isDefault,
    pieceSets,
    globalConnections,
  }: {
    project: ProjectWithLimits;
    isDefault: boolean;
    pieceSets: PieceSet[];
    globalConnections: AppConnectionWithoutSensitiveData[];
  }): ProjectSettingsValues {
    return {
      displayName: project.displayName,
      externalId: project.externalId ?? '',
      isDefault,
      sensitive: project.sensitive,
      pieceSetId:
        project.pieceSetId ??
        pieceSets.find((pieceSet) => pieceSet.isDefault)?.id ??
        null,
      workerGroupId: project.workerGroupId ?? null,
      maxConcurrentJobs: project.maxConcurrentJobs ?? null,
      activeFlowsLimit: project.plan.activeFlowsLimit ?? null,
      globalConnectionExternalIds: globalConnections
        .filter((connection) => connection.projectIds.includes(project.id))
        .map((connection) => connection.externalId),
    };
  },
  async save({
    projectId,
    values,
    dirty,
  }: {
    projectId: string;
    values: ProjectSettingsValues;
    dirty: Partial<Readonly<FieldNamesMarkedBoolean<ProjectSettingsValues>>>;
  }): Promise<{ failed: SeparatelySavedField[]; movedWaitingRuns: number }> {
    const request = projectRequest({ values, dirty });
    if (Object.keys(request).length > 0) {
      const updated = await api.post<ProjectWithLimits>(
        `/v1/projects/${projectId}`,
        request,
      );
      projectCollectionUtils.syncFromServer(updated);
    }
    const failed: SeparatelySavedField[] = [];
    const pieceSetId = values.pieceSetId;
    if (dirty.pieceSetId && !isNil(pieceSetId)) {
      const { error } = await tryCatch(() =>
        pieceSetsApi.assignProjects(pieceSetId, { projectIds: [projectId] }),
      );
      if (error) failed.push('pieceSetId');
    }
    let movedWaitingRuns = 0;
    if (dirty.workerGroupId) {
      const { data, error } = await tryCatch(() =>
        workerGroupsApi.assignProjects({
          projects: [projectId],
          workerGroupId: values.workerGroupId,
        }),
      );
      if (error) {
        failed.push('workerGroupId');
      } else {
        movedWaitingRuns = data.movedWaitingRuns;
        projectCollectionUtils.setWorkerGroup({
          projectIds: [projectId],
          workerGroupId: values.workerGroupId,
        });
      }
    }
    return { failed, movedWaitingRuns };
  },
  keepFailed({
    submitted,
    previous,
    failed,
  }: {
    submitted: ProjectSettingsValues;
    previous:
      | { pieceSetId?: string | null; workerGroupId?: string | null }
      | undefined;
    failed: SeparatelySavedField[];
  }): ProjectSettingsValues {
    return failed.reduce(
      (values, field) => ({ ...values, [field]: previous?.[field] ?? null }),
      submitted,
    );
  },
  partialFailureMessage(failed: SeparatelySavedField[]): string {
    if (failed.length === 2) {
      return t(
        'Everything else was saved, except the piece set and worker group.',
      );
    }
    return failed[0] === 'pieceSetId'
      ? t('Everything else was saved, except the piece set.')
      : t('Everything else was saved, except the worker group.');
  },
  async refreshAfterSave(queryClient: QueryClient) {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: platformProjectQueries.keys.all,
      }),
      queryClient.invalidateQueries({ queryKey: ['platform'] }),
      queryClient.invalidateQueries({ queryKey: pieceSetKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['projects-for-platforms'] }),
      pieceCacheUtils.invalidatePieceCaches(queryClient),
      projectCollectionUtils.refetchProjects(),
      queryClient.invalidateQueries({ queryKey: ['worker-groups-v2'] }),
      queryClient.invalidateQueries({
        queryKey: globalConnectionsQueries.getGlobalConnectionsQueryKey([]),
      }),
    ]);
  },
  validateName(value: string): true | string {
    return value.trim() !== '' || t(formErrors.required);
  },
  validateExternalId({
    value,
    saved,
  }: {
    value: string;
    saved: string;
  }): true | string {
    if (saved !== '' && value.trim() === '') {
      return t("An external ID can't be removed once set.");
    }
    return true;
  },
  validateWholeNumber(value: number | null): true | string {
    if (isNil(value) || (Number.isInteger(value) && value >= 1)) {
      return true;
    }
    return t('Enter a whole number, 1 or more.');
  },
};

function projectRequest({
  values,
  dirty,
}: {
  values: ProjectSettingsValues;
  dirty: Partial<Readonly<FieldNamesMarkedBoolean<ProjectSettingsValues>>>;
}): UpdateProjectPlatformRequest {
  return {
    ...(dirty.displayName ? { displayName: values.displayName.trim() } : {}),
    ...(dirty.externalId ? { externalId: values.externalId.trim() } : {}),
    ...(dirty.isDefault ? { isDefault: values.isDefault } : {}),
    ...(dirty.sensitive ? { sensitive: values.sensitive } : {}),
    ...(dirty.maxConcurrentJobs
      ? { maxConcurrentJobs: values.maxConcurrentJobs }
      : {}),
    ...(dirty.activeFlowsLimit
      ? { plan: { activeFlowsLimit: values.activeFlowsLimit } }
      : {}),
    ...(dirty.globalConnectionExternalIds
      ? { globalConnectionExternalIds: values.globalConnectionExternalIds }
      : {}),
  };
}

type SeparatelySavedField = 'pieceSetId' | 'workerGroupId';

export type ProjectSettingsValues = {
  displayName: string;
  externalId: string;
  isDefault: boolean;
  sensitive: boolean;
  pieceSetId: string | null;
  workerGroupId: string | null;
  maxConcurrentJobs: number | null;
  activeFlowsLimit: number | null;
  globalConnectionExternalIds: string[];
};
