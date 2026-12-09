import {
  PieceSelectorTabConfig,
  PieceSelectorTabSection,
} from '@activepieces/shared';
import { arrayMove } from '@dnd-kit/sortable';

const getGroupPieceNames = ({
  tab,
  groupId,
}: {
  tab: PieceSelectorTabConfig;
  groupId: string | null;
}): string[] =>
  groupId === null
    ? tab.pieceNames ?? []
    : tab.sections?.find((section) => section.id === groupId)?.pieceNames ?? [];

const findPieceGroupId = ({
  tab,
  pieceName,
}: {
  tab: PieceSelectorTabConfig;
  pieceName: string;
}): string | null | undefined => {
  if ((tab.pieceNames ?? []).includes(pieceName)) {
    return null;
  }
  return tab.sections?.find((section) => section.pieceNames.includes(pieceName))
    ?.id;
};

const addPiece = ({
  tab,
  groupId,
  pieceName,
}: {
  tab: PieceSelectorTabConfig;
  groupId: string | null;
  pieceName: string;
}): PieceSelectorTabConfig => {
  const fromGroupId = findPieceGroupId({ tab, pieceName });
  const withoutPiece =
    fromGroupId === undefined
      ? tab
      : removePiece({ tab, groupId: fromGroupId, pieceName });
  return setGroupPieceNames({
    tab: withoutPiece,
    groupId,
    pieceNames: [
      ...getGroupPieceNames({ tab: withoutPiece, groupId }),
      pieceName,
    ],
  });
};

const removePiece = ({
  tab,
  groupId,
  pieceName,
}: {
  tab: PieceSelectorTabConfig;
  groupId: string | null;
  pieceName: string;
}): PieceSelectorTabConfig =>
  setGroupPieceNames({
    tab,
    groupId,
    pieceNames: getGroupPieceNames({ tab, groupId }).filter(
      (name) => name !== pieceName,
    ),
  });

const toRows = (tab: PieceSelectorTabConfig): PieceSelectorTabRow[] => [
  ...(tab.pieceNames ?? []).map((pieceName) =>
    pieceRow({ groupId: null, pieceName }),
  ),
  ...(tab.sections ?? []).flatMap((section) => [
    { kind: 'section' as const, id: `section:${section.id}`, section },
    ...section.pieceNames.map((pieceName) =>
      pieceRow({ groupId: section.id, pieceName }),
    ),
  ]),
];

const moveRow = ({
  tab,
  activeIndex,
  overIndex,
}: {
  tab: PieceSelectorTabConfig;
  activeIndex: number;
  overIndex: number;
}): PieceSelectorTabConfig => {
  const rows = toRows(tab);
  const active = rows[activeIndex];
  if (!active || !rows[overIndex]) {
    return tab;
  }
  if (active.kind === 'piece') {
    return fromRows({ tab, rows: arrayMove(rows, activeIndex, overIndex) });
  }
  const sections = tab.sections ?? [];
  const sectionsUpToOver = rows
    .slice(0, overIndex + 1)
    .filter((row) => row.kind === 'section').length;
  return {
    ...tab,
    sections: arrayMove(
      sections,
      sections.findIndex((section) => section.id === active.section.id),
      Math.max(sectionsUpToOver - 1, 0),
    ),
  };
};

function pieceRow({
  groupId,
  pieceName,
}: {
  groupId: string | null;
  pieceName: string;
}): PieceSelectorTabRow {
  return {
    kind: 'piece',
    id: `piece:${groupId ?? ''}:${pieceName}`,
    groupId,
    pieceName,
  };
}

function fromRows({
  tab,
  rows,
}: {
  tab: PieceSelectorTabConfig;
  rows: PieceSelectorTabRow[];
}): PieceSelectorTabConfig {
  const pieceNames: string[] = [];
  const sections: PieceSelectorTabSection[] = [];
  for (const row of rows) {
    if (row.kind === 'section') {
      sections.push({ ...row.section, pieceNames: [] });
    } else if (sections.length === 0) {
      pieceNames.push(row.pieceName);
    } else {
      sections[sections.length - 1].pieceNames.push(row.pieceName);
    }
  }
  return { ...tab, pieceNames, sections };
}

function setGroupPieceNames({
  tab,
  groupId,
  pieceNames,
}: {
  tab: PieceSelectorTabConfig;
  groupId: string | null;
  pieceNames: string[];
}): PieceSelectorTabConfig {
  if (groupId === null) {
    return { ...tab, pieceNames };
  }
  return {
    ...tab,
    sections: (tab.sections ?? []).map((section) =>
      section.id === groupId ? { ...section, pieceNames } : section,
    ),
  };
}

export const pieceSelectorEditUtils = {
  addPiece,
  findPieceGroupId,
  getGroupPieceNames,
  moveRow,
  removePiece,
  toRows,
};

export type PieceSelectorTabRow =
  | {
      kind: 'section';
      id: string;
      section: PieceSelectorTabSection;
    }
  | {
      kind: 'piece';
      id: string;
      groupId: string | null;
      pieceName: string;
    };
