import { isNil, LocalesEnum, tryCatch } from '@activepieces/core-utils';
import {
  PieceMetadataModel,
  PieceMetadataModelSummary,
  PropertyType,
  ExecutePropsResult,
} from '@activepieces/pieces-framework';
import {
  AddPieceRequestBody,
  ApEdition,
  FlowActionType,
  flowPieceUtil,
  PieceAudienceFilter,
  PieceOptionRequest,
  FlowTriggerType,
  ApFlagId,
  ApEnvironment,
  SuggestionType,
  TelemetryEventName,
} from '@activepieces/shared';
import {
  QueryClient,
  QueryKey,
  useMutation,
  usePrefetchQuery,
  useQueries,
  useQuery,
  UseQueryResult,
} from '@tanstack/react-query';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import semver from 'semver';

import { useTelemetry } from '@/components/providers/telemetry-provider';
import { appConnectionsApi } from '@/features/connections/api/app-connections';
import {
  StepMetadataWithSuggestions,
  CategorizedStepMetadataWithSuggestions,
} from '@/features/pieces/types';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';
import { localeUtils } from '@/lib/locale-utils';

import { piecesApi } from '../api/pieces-api';
import {
  PieceSelectorTabType,
  usePieceSelectorTabs,
} from '../stores/piece-selector-tabs-provider';
import { pieceSearchUtils } from '../utils/piece-search-utils';
import { pieceSelectorCustomization } from '../utils/piece-selector-customization';

import { stepsHooks } from './steps-hooks';

type UsePieceModelForStepSettings = {
  name: string;
  version: string | undefined;
  enabled?: boolean;
};

type UsePieceProps = {
  name: string;
  version?: string;
  enabled?: boolean;
  audience?: PieceAudienceFilter;
};

type UseAvailablePieceProps = {
  name: string;
  projectId?: string;
};

type UsePieceNamesProps = {
  names: string[];
};

type UsePieceSummariesByNamesProps = UsePieceNamesProps & {
  skipProjectFilter?: boolean;
};

type UseMultiplePiecesProps = UsePieceNamesProps & {
  audience?: PieceAudienceFilter;
};

type UsePiecesProps = {
  projectId?: string;
  searchQuery?: string;
  includeHidden?: boolean;
  isTableQuery?: boolean;
  skipProjectFilter?: boolean;
  suggestionType?: SuggestionType;
  enabled?: boolean;
  keepPreviousResults?: boolean;
  audience?: PieceAudienceFilter;
};
type UsePrefetchPiecesProps = {
  skipProjectFilter?: boolean;
};
type UsePiecesSearchProps = {
  searchQuery: string;
  enabled?: boolean;
  type: 'action' | 'trigger';
  shouldCaptureEvent: boolean;
  hiddenStepTypes?: FlowActionType[];
};

export const pieceQueryKey = ({
  name,
  version,
  locale,
  audience,
}: {
  name: string;
  version: string | undefined;
  locale: string;
  audience?: PieceAudienceFilter;
}): QueryKey => ['piece', name, version, locale, audience];

export const piecesHooks = {
  usePiece: ({ name, version, enabled = true, audience }: UsePieceProps) => {
    const { i18n } = useTranslation();
    const query = useQuery<PieceMetadataModel, Error>({
      queryKey: pieceQueryKey({
        name,
        version,
        locale: i18n.language,
        audience,
      }),
      queryFn: () =>
        piecesApi.get({
          name,
          version,
          locale: i18n.language as LocalesEnum,
          audience,
        }),
      staleTime: Infinity,
      enabled,
      retry: (failureCount, error) => {
        if (isPieceNotFoundError(error)) {
          return false;
        }
        return failureCount < 3;
      },
    });
    return {
      pieceModel: query.data,
      isLoading: query.isLoading,
      isSuccess: query.isSuccess,
      isError: query.isError,
      isNotFound: query.isError && isPieceNotFoundError(query.error),
      refetch: query.refetch,
    };
  },
  useAvailablePiece: ({ name, projectId }: UseAvailablePieceProps) => {
    const { i18n } = useTranslation();
    const query = useQuery<PieceMetadataModel | null, Error>({
      queryKey: ['piece-availability', name, i18n.language, projectId],
      queryFn: async () => {
        const { data, error } = await tryCatch(() =>
          piecesApi.get({
            name,
            locale: i18n.language as LocalesEnum,
            projectId,
          }),
        );
        if (!error) {
          return data;
        }
        if (isPieceNotFoundError(error)) {
          return null;
        }
        throw error;
      },
      staleTime: Infinity,
    });
    return {
      pieceModel: query.data,
      isLoading: query.isLoading,
      isError: query.isError,
      refetch: query.refetch,
    };
  },
  usePieceModelForStepSettings: ({
    name,
    version,
    enabled = true,
  }: UsePieceModelForStepSettings) => {
    const exactVersion = version
      ? flowPieceUtil.getExactVersion(version)
      : undefined;
    const pieceQuery = piecesHooks.usePiece({
      name,
      version: exactVersion,
      enabled,
      audience: PieceAudienceFilter.ALL,
    });
    return {
      pieceModel: pieceQuery.pieceModel,
      isLoading: pieceQuery.isLoading,
      isSuccess: pieceQuery.isSuccess,
      isNotFound: pieceQuery.isNotFound,
      refetch: pieceQuery.refetch,
    };
  },
  useMultiplePieces: ({ names, audience }: UseMultiplePiecesProps) => {
    const { i18n } = useTranslation();
    return useQueries({
      queries: names.map((name) =>
        latestPieceQueryOptions({ name, language: i18n.language, audience }),
      ),
    });
  },
  usePiecesByName: ({ names, audience }: UseMultiplePiecesProps) => {
    const { i18n } = useTranslation();
    return useQueries({
      queries: names.map((name) =>
        latestPieceQueryOptions({ name, language: i18n.language, audience }),
      ),
      combine: piecesByNameFromResults,
    });
  },
  usePieceSummariesByNames: ({
    names,
    skipProjectFilter = false,
  }: UsePieceSummariesByNamesProps) => {
    const { pieces, isLoading } = piecesHooks.usePieces({ skipProjectFilter });
    const summaries = useMemo(() => {
      if (!pieces) return [];
      const byName = new Map(pieces.map((p) => [p.name, p]));
      return names
        .map((name) => byName.get(name))
        .filter((p): p is PieceMetadataModelSummary => !!p);
    }, [pieces, names]);
    return { summaries, isLoading };
  },
  usePieceSummary: ({ name }: { name: string }) => {
    const { pieces, isLoading } = piecesHooks.usePieces({});
    const summary = useMemo(
      () => pieces?.find((p) => p.name === name),
      [pieces, name],
    );
    return { summary, isLoading };
  },
  usePieces: ({
    projectId,
    searchQuery,
    includeHidden = false,
    isTableQuery = false,
    skipProjectFilter = false,
    suggestionType,
    enabled = true,
    keepPreviousResults = false,
    audience,
  }: UsePiecesProps) => {
    const { i18n } = useTranslation();
    const query = useQuery<PieceMetadataModelSummary[], Error>({
      ...piecesQueryOptions({
        projectId,
        searchQuery,
        includeHidden,
        isTableQuery,
        skipProjectFilter,
        suggestionType,
        locale: i18n.language as LocalesEnum,
        keepPreviousResults,
        audience,
      }),
      enabled,
    });
    return {
      pieces: query.data,
      isLoading: query.isLoading,
      isError: query.isError,
      isLoadingError: query.isLoadingError,
      error: query.error,
      refetch: query.refetch,
    };
  },
  usePrefetchPieces: ({
    skipProjectFilter = false,
  }: UsePrefetchPiecesProps) => {
    const { i18n } = useTranslation();
    usePrefetchQuery(
      piecesQueryOptions({
        includeHidden: false,
        isTableQuery: false,
        skipProjectFilter,
        locale: i18n.language as LocalesEnum,
      }),
    );
  },
  usePiecesSearch: (
    props: UsePiecesSearchProps,
  ): {
    isLoading: boolean;
    isError: boolean;
    refetch: () => Promise<unknown>;
    data: CategorizedStepMetadataWithSuggestions[];
  } => {
    const { selectedTab, selectedCustomTabId } = usePieceSelectorTabs();
    const { capture } = useTelemetry();
    const { data: environment } = flagsHooks.useFlag<ApEnvironment>(
      ApFlagId.ENVIRONMENT,
    );
    const {
      metadata,
      isLoading: isLoadingPieces,
      isError,
      refetch,
    } = stepsHooks.useAllStepsMetadata(props);
    const { platform } = platformHooks.useCurrentPlatform();
    if (!metadata || isLoadingPieces) {
      return {
        isLoading: !isError,
        isError,
        refetch,
        data: [],
      };
    }
    const pieces = filterOutPiecesWithNoSuggestions(metadata).filter(
      (stepMetadata) =>
        !(props.hiddenStepTypes ?? []).some(
          (hiddenType) => hiddenType === stepMetadata.type,
        ),
    );
    if (
      selectedTab === PieceSelectorTabType.NONE &&
      props.shouldCaptureEvent &&
      props.searchQuery.length > 3
    ) {
      capture({
        name: TelemetryEventName.PIECE_SELECTOR_SEARCH,
        payload: {
          search: props.searchQuery,
          isTrigger: props.type === 'trigger',
          selectedActionOrTriggerName: null,
        },
      });
    }
    return {
      isLoading: false,
      isError,
      refetch,
      data: pieceSearchUtils.getTabCategories({
        pieces,
        tab: selectedTab,
        customTab: pieceSelectorCustomization.getCustomTab({
          config: platform.pieceSelectorConfig,
          customTabId: selectedCustomTabId,
        }),
        pinnedPieceNames: platform.pinnedPieces ?? [],
        type: props.type,
        environment,
      }),
    };
  },
  usePieceOptions: <
    T extends
      | PropertyType.DYNAMIC
      | PropertyType.DROPDOWN
      | PropertyType.MULTI_SELECT_DROPDOWN,
  >({
    onSuccess,
    onError,
    onMutate,
  }: {
    onSuccess: (data: ExecutePropsResult<T>) => void;
    onError: (error: Error) => void;
    onMutate: () => void;
  }) => {
    return useMutation<
      ExecutePropsResult<T>,
      Error,
      { request: PieceOptionRequest; propertyType: T }
    >({
      mutationFn: async ({ request, propertyType }) => {
        onMutate();
        return piecesApi.options(request, propertyType);
      },
      onSuccess,
      onError,
      retry: 1,
      retryDelay: 1000,
    });
  },
  usePieceVersions: (pieceName: string) => {
    const { data: release } = flagsHooks.useFlag<string>(
      ApFlagId.CURRENT_VERSION,
    );
    const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
    const query = useQuery({
      queryKey: ['pieces-registry', release, edition],
      queryFn: () => piecesApi.registry(release!, edition!),
      staleTime: Infinity,
      enabled: !!pieceName && !!release && !!edition,
      select: (registry) =>
        registry
          .filter((entry) => entry.name === pieceName)
          .map((entry) => ({ version: entry.version }))
          .sort((a, b) => semver.rcompare(a.version, b.version)),
    });
    return {
      pieceVersions: query.data,
      isLoading: query.isLoading,
    };
  },
  useLatestPieceVersion: (pieceName: string | undefined) => {
    const { i18n } = useTranslation();
    const query = useQuery<
      PieceMetadataModelSummary[],
      Error,
      Map<string, string>
    >({
      ...piecesQueryOptions({
        includeHidden: false,
        isTableQuery: false,
        skipProjectFilter: false,
        locale: i18n.language as LocalesEnum,
      }),
      enabled: !isNil(pieceName),
      select: latestVersionByPieceName,
    });
    return isNil(pieceName) ? undefined : query.data?.get(pieceName);
  },
  usePieceForEmbeddingConnection: ({
    pieceName,
    connectionExternalId,
  }: {
    pieceName: string;
    connectionExternalId: string;
  }) => {
    const { i18n } = useTranslation();
    const locale = localeUtils.activeLocale(i18n);
    return useQuery<PieceMetadataModel, Error>({
      queryKey: ['piece', pieceName, connectionExternalId, locale],
      queryFn: async () => {
        const appConnection = (
          await appConnectionsApi.list({
            pieceName: [pieceName],
            limit: 1,
            projectId: authenticationSession.getProjectId()!,
          })
        ).data.find(
          (connection) => connection.externalId === connectionExternalId,
        );
        if (!appConnection) {
          return piecesApi.get({ name: pieceName, locale });
        }
        return piecesApi.get({
          name: appConnection.pieceName,
          version: appConnection.pieceVersion,
          locale,
        });
      },
      staleTime: Infinity,
    });
  },
};

export const piecesMutations = {
  useInstallPiece: ({
    onSuccess,
    onError,
  }: {
    onSuccess: () => void;
    onError: (error: unknown) => void;
  }) => {
    return useMutation({
      mutationFn: (data: AddPieceRequestBody) => piecesApi.install(data),
      onSuccess,
      onError,
    });
  },
};

const isPieceNotFoundError = (error: unknown) =>
  api.isError(error) && error.response?.status === 404;

const filterOutPiecesWithNoSuggestions = (
  stepsMetadata: StepMetadataWithSuggestions[],
) => {
  return stepsMetadata.filter((metadata) => {
    const isActionWithSuggestions =
      metadata.type === FlowActionType.PIECE &&
      metadata.suggestedActions &&
      metadata.suggestedActions.length > 0;

    const isTriggerWithSuggestions =
      metadata.type === FlowTriggerType.PIECE &&
      metadata.suggestedTriggers &&
      metadata.suggestedTriggers.length > 0;

    const isNotPieceType =
      metadata.type !== FlowActionType.PIECE &&
      metadata.type !== FlowTriggerType.PIECE;
    return (
      isActionWithSuggestions || isTriggerWithSuggestions || isNotPieceType
    );
  });
};

function latestPieceQueryOptions({
  name,
  language,
  audience,
}: {
  name: string;
  language: string;
  audience?: PieceAudienceFilter;
}) {
  return {
    queryKey: pieceQueryKey({
      name,
      version: undefined,
      locale: language,
      audience,
    }),
    queryFn: () =>
      piecesApi.get({
        name,
        version: undefined,
        locale: Object.values(LocalesEnum).find(
          (locale) => locale === language,
        ),
        audience,
      }),
    staleTime: Infinity,
  };
}

function piecesByNameFromResults(
  results: UseQueryResult<PieceMetadataModel>[],
): Map<string, PieceMetadataModel> {
  return new Map(
    results
      .map((result) => result.data)
      .filter((piece) => piece !== undefined)
      .map((piece) => [piece.name, piece]),
  );
}

function invalidatePieceCaches(queryClient: QueryClient): Promise<void[]> {
  const pieceDerivedQueryKeys = [
    ['pieces'],
    ['pieces-table'],
    ['pieces-metadata'],
    ['piece'],
    ['piece-availability'],
  ];
  return Promise.all(
    pieceDerivedQueryKeys.map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );
}

export const pieceCacheUtils = { invalidatePieceCaches };

function latestVersionByPieceName(
  pieces: PieceMetadataModelSummary[],
): Map<string, string> {
  return new Map(pieces.map((piece) => [piece.name, piece.version]));
}

function piecesQueryOptions({
  projectId,
  searchQuery,
  includeHidden,
  isTableQuery,
  skipProjectFilter,
  suggestionType,
  locale,
  keepPreviousResults = false,
  audience,
}: {
  projectId?: string;
  searchQuery?: string;
  includeHidden: boolean;
  isTableQuery: boolean;
  skipProjectFilter: boolean;
  suggestionType?: SuggestionType;
  locale: LocalesEnum;
  keepPreviousResults?: boolean;
  audience?: PieceAudienceFilter;
}) {
  const queriedProjectId = skipProjectFilter
    ? undefined
    : projectId ?? authenticationSession.getProjectId() ?? undefined;
  return {
    queryKey: [
      isTableQuery ? 'pieces-table' : 'pieces',
      queriedProjectId,
      searchQuery,
      includeHidden,
      skipProjectFilter,
      suggestionType,
      locale,
      audience,
    ],
    queryFn: () =>
      piecesApi.list({
        projectId: queriedProjectId,
        searchQuery,
        includeHidden,
        suggestionType,
        locale,
        audience,
      }),
    staleTime: searchQuery ? SEARCH_RESULTS_STALE_TIME_MS : Infinity,
    ...(keepPreviousResults
      ? {
          placeholderData: (
            previousPieces: PieceMetadataModelSummary[] | undefined,
            previousQuery: { queryKey: QueryKey } | undefined,
          ) =>
            previousQuery?.queryKey[PROJECT_ID_KEY_INDEX] === queriedProjectId
              ? previousPieces
              : undefined,
        }
      : {}),
  };
}

const SEARCH_RESULTS_STALE_TIME_MS = 5 * 60 * 1000;
const PROJECT_ID_KEY_INDEX = 1;

export const pieceQueryOptions = { latest: latestPieceQueryOptions };
