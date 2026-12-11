import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDebouncedCallback } from 'use-debounce';

import {
  AutomationType,
  AutomationsFilters,
  AutomationsSort,
  FolderView,
} from '../lib/types';
import { automationsUtils } from '../lib/utils';

export function useAutomationsFilters() {
  const [searchParams, setSearchParams] = useSearchParams();

  const [searchInput, setSearchInput] = useState(
    () => searchParams.get(SEARCH_PARAM) ?? '',
  );
  const searchTerm = searchParams.get(SEARCH_PARAM) ?? '';
  const statusKey = searchParams.getAll(STATUS_PARAM).join('\0');
  const connectionKey = searchParams.getAll(CONNECTION_PARAM).join('\0');
  const ownerKey = searchParams.getAll(OWNER_PARAM).join('\0');
  const statusFilter = useMemo(() => splitKey(statusKey), [statusKey]);
  const connectionFilter = useMemo(
    () => splitKey(connectionKey),
    [connectionKey],
  );
  const ownerFilter = useMemo(() => splitKey(ownerKey), [ownerKey]);
  const typeKey = searchParams.getAll(TYPE_PARAM).join('\0');
  const typeFilter = useMemo(
    () => splitKey(typeKey).filter(isAutomationType),
    [typeKey],
  );
  const madeByAssistant = searchParams.get(MADE_BY_PARAM) === MADE_BY_ASSISTANT;
  const spaceKey = searchParams.getAll(SPACE_PARAM).join('\0');
  const spaceFilter = useMemo(() => splitKey(spaceKey), [spaceKey]);
  const folderParam =
    searchParams.get(FOLDER_PARAM) ?? searchParams.get(LEGACY_FOLDER_PARAM);
  const folderView = useMemo(
    () => automationsUtils.parseFolderView(folderParam),
    [folderParam],
  );
  const sort = parseSort(searchParams.get(SORT_PARAM));

  const updateParams = useCallback(
    (updates: Record<string, string | string[] | null>) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(updates)) {
            next.delete(key);
            if (value === null || value === '') continue;
            if (Array.isArray(value)) {
              value.forEach((v) => next.append(key, v));
            } else {
              next.set(key, value);
            }
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const debouncedSetSearch = useDebouncedCallback((value: string) => {
    updateParams({ [SEARCH_PARAM]: value || null });
  }, 300);

  const handleSearchChange = useCallback(
    (value: string) => {
      setSearchInput(value);
      debouncedSetSearch(value);
    },
    [debouncedSetSearch],
  );

  const setStatusFilter = useCallback(
    (value: string[]) =>
      updateParams({ [STATUS_PARAM]: value.length > 0 ? value : null }),
    [updateParams],
  );

  const setConnectionFilter = useCallback(
    (value: string[]) =>
      updateParams({ [CONNECTION_PARAM]: value.length > 0 ? value : null }),
    [updateParams],
  );

  const setOwnerFilter = useCallback(
    (value: string[]) =>
      updateParams({ [OWNER_PARAM]: value.length > 0 ? value : null }),
    [updateParams],
  );

  const setTypeFilter = useCallback(
    (value: AutomationType[]) =>
      updateParams({ [TYPE_PARAM]: value.length > 0 ? value : null }),
    [updateParams],
  );

  const clearFlowOnlyFilters = useCallback(
    () => updateParams({ [STATUS_PARAM]: null, [CONNECTION_PARAM]: null }),
    [updateParams],
  );

  const setSpaceFilter = useCallback(
    (value: string[]) =>
      updateParams({ [SPACE_PARAM]: value.length > 0 ? value : null }),
    [updateParams],
  );

  const setMadeByAssistant = useCallback(
    (value: boolean) =>
      updateParams({ [MADE_BY_PARAM]: value ? MADE_BY_ASSISTANT : null }),
    [updateParams],
  );

  const setFolderView = useCallback(
    (view: FolderView) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete(LEGACY_FOLDER_PARAM);
        const value = automationsUtils.folderViewToParam(view);
        if (value) {
          next.set(FOLDER_PARAM, value);
        } else {
          next.delete(FOLDER_PARAM);
        }
        return next;
      });
    },
    [setSearchParams],
  );

  const setSort = useCallback(
    (value: AutomationsSort) =>
      updateParams({ [SORT_PARAM]: value === 'default' ? null : value }),
    [updateParams],
  );

  const filters: AutomationsFilters = {
    searchTerm,
    statusFilter,
    connectionFilter,
    ownerFilter,
    typeFilter,
    madeByAssistant,
    spaceFilter,
  };

  const clearAllFilters = useCallback(() => {
    debouncedSetSearch.cancel();
    setSearchInput('');
    updateParams(Object.fromEntries(FILTER_PARAMS.map((key) => [key, null])));
  }, [updateParams, debouncedSetSearch]);

  return {
    searchInput,
    handleSearchChange,
    setStatusFilter,
    setConnectionFilter,
    setOwnerFilter,
    setTypeFilter,
    setMadeByAssistant,
    setSpaceFilter,
    clearFlowOnlyFilters,
    folderView,
    setFolderView,
    sort,
    setSort,
    filters,
    filtersActive: automationsUtils.hasActiveFilters(filters),
    clearAllFilters,
  };
}

function splitKey(key: string): string[] {
  return key.length > 0 ? key.split('\0') : [];
}

function isAutomationType(value: string): value is AutomationType {
  return value === 'flow' || value === 'agent';
}

function parseSort(value: string | null): AutomationsSort {
  switch (value) {
    case 'name-asc':
    case 'name-desc':
      return value;
    default:
      return 'default';
  }
}

const SEARCH_PARAM = 'search';
const STATUS_PARAM = 'status';
const CONNECTION_PARAM = 'connection';
const OWNER_PARAM = 'owner';
const FOLDER_PARAM = 'folder';
const LEGACY_FOLDER_PARAM = 'folderId';
const SORT_PARAM = 'sort';
const TYPE_PARAM = 'type';
const MADE_BY_PARAM = 'made';
const MADE_BY_ASSISTANT = 'assistant';
const SPACE_PARAM = 'space';

const FILTER_PARAMS = [
  SEARCH_PARAM,
  STATUS_PARAM,
  CONNECTION_PARAM,
  OWNER_PARAM,
  TYPE_PARAM,
  MADE_BY_PARAM,
  SPACE_PARAM,
] as const;
