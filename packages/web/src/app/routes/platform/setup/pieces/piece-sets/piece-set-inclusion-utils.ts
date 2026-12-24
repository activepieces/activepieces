import {
  PieceSelection,
  PieceSelectionMode,
  PieceSet,
  requiredActionsUtil,
  UpdatePieceSetRequestBody,
} from '@activepieces/shared';

function setPiecesIncluded({
  pieces,
  pieceNames,
  included,
}: {
  pieces: PieceSelection;
  pieceNames: string[];
  included: boolean;
}): PieceSelection {
  const exceptionMeansExcluded = pieces.mode === PieceSelectionMode.INCLUDE_ALL;
  const exceptionsWithout = pieces.exceptions.filter(
    (name) => !pieceNames.includes(name),
  );
  const shouldBeExceptions = exceptionMeansExcluded ? !included : included;
  return {
    mode: pieces.mode,
    exceptions: shouldBeExceptions
      ? [...exceptionsWithout, ...pieceNames]
      : exceptionsWithout,
  };
}

function findExcludedRequiredActions({
  pieceSet,
  request,
}: {
  pieceSet: PieceSet;
  request: UpdatePieceSetRequestBody;
}): Record<string, string[]> {
  const { config } = pieceSet;
  const configAfterChange = {
    ...config,
    pieces: request.pieces ?? config.pieces,
    selectedActions: {
      ...config.selectedActions,
      ...selectedActionsFromRequest(request),
    },
  };
  return requiredActionsUtil.findExcludedRequiredActions({
    config: configAfterChange,
    requiredActions: config.requiredActions.actions,
  });
}

function hasExcludedRequiredActions({
  pieceSet,
  request,
}: {
  pieceSet: PieceSet;
  request: UpdatePieceSetRequestBody;
}): boolean {
  return (
    Object.keys(findExcludedRequiredActions({ pieceSet, request })).length > 0
  );
}

function selectedActionsFromRequest(
  request: UpdatePieceSetRequestBody,
): Record<string, string[]> {
  const actionSelections = Object.entries(request.actions ?? {});
  const selectedEntries = actionSelections.flatMap(
    ([name, selection]): [string, string[]][] =>
      selection.mode === 'selected' ? [[name, selection.selected]] : [],
  );
  return Object.fromEntries(selectedEntries);
}

function determineSelectionCheckboxState({
  checkedCount,
  totalCount,
}: {
  checkedCount: number;
  totalCount: number;
}): boolean | 'indeterminate' {
  if (checkedCount === 0) {
    return false;
  }
  return checkedCount === totalCount ? true : 'indeterminate';
}

function toggleAllVisible({
  checkedNames,
  allNames,
  visibleNames,
  requiredNames,
}: {
  checkedNames: string[];
  allNames: string[];
  visibleNames: string[];
  requiredNames: string[];
}): string[] {
  const isEveryVisibleChecked = visibleNames.every((name) =>
    checkedNames.includes(name),
  );
  return allNames.filter((name) => {
    if (!visibleNames.includes(name)) {
      return checkedNames.includes(name);
    }
    return !isEveryVisibleChecked || requiredNames.includes(name);
  });
}

function flipSelectionMode({
  current,
  mode,
  knownPieceNames,
}: {
  current: PieceSelection;
  mode: PieceSelectionMode;
  knownPieceNames: string[];
}): PieceSelection {
  if (current.mode === mode) {
    return current;
  }
  const listed = new Set(current.exceptions);
  return {
    mode,
    exceptions: knownPieceNames.filter((name) => !listed.has(name)),
  };
}

function summarizeComponents({
  pieceSet,
  piece,
}: {
  pieceSet: PieceSet;
  piece: { name: string; actions: number; triggers: number };
}): ComponentsSummary {
  const { selectedActions, selectedTriggers } = pieceSet.config;
  const total = piece.actions + piece.triggers;
  const selected =
    (selectedActions[piece.name]?.length ?? piece.actions) +
    (selectedTriggers[piece.name]?.length ?? piece.triggers);
  return { selected, total, limited: selected < total };
}

function hasRequiredActions({
  pieceSet,
  pieceName,
}: {
  pieceSet: PieceSet;
  pieceName: string;
}): boolean {
  return (pieceSet.config.requiredActions.actions[pieceName]?.length ?? 0) > 0;
}

export const pieceSetInclusionUtils = {
  setPiecesIncluded,
  flipSelectionMode,
  summarizeComponents,
  hasRequiredActions,
  findExcludedRequiredActions,
  hasExcludedRequiredActions,
  determineSelectionCheckboxState,
  toggleAllVisible,
};

type ComponentsSummary = {
  selected: number;
  total: number;
  limited: boolean;
};
