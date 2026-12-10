import { FlowRun, FlowRunStatus } from '@activepieces/shared';

function toRow(run: FlowRun): SelectedRow {
  return {
    id: run.id,
    status: run.status,
    flowId: run.flowId,
    flowVersionId: run.flowVersionId,
  };
}

function isSelected({
  selection,
  runId,
}: {
  selection: RunsSelection;
  runId: string;
}): boolean {
  return selection.mode === 'all'
    ? !selection.excluded.includes(runId)
    : selection.rows.some((row) => row.id === runId);
}

function toggle({
  selection,
  run,
  checked,
}: {
  selection: RunsSelection;
  run: FlowRun;
  checked: boolean;
}): RunsSelection {
  if (selection.mode === 'all') {
    const excluded = checked
      ? selection.excluded.filter((id) => id !== run.id)
      : [...selection.excluded, run.id];
    return { mode: 'all', excluded };
  }
  const rows = selection.rows.filter((row) => row.id !== run.id);
  return { mode: 'some', rows: checked ? [...rows, toRow(run)] : rows };
}

function selectPage({
  selection,
  runs,
  checked,
}: {
  selection: RunsSelection;
  runs: FlowRun[];
  checked: boolean;
}): RunsSelection {
  if (!checked) {
    return EMPTY_SELECTION;
  }
  if (selection.mode === 'all') {
    const pageIds = runs.map((run) => run.id);
    return {
      mode: 'all',
      excluded: selection.excluded.filter((id) => !pageIds.includes(id)),
    };
  }
  const others = selection.rows.filter(
    (row) => !runs.some((run) => run.id === row.id),
  );
  return { mode: 'some', rows: [...others, ...runs.map(toRow)] };
}

function pageState({
  selection,
  runs,
}: {
  selection: RunsSelection;
  runs: FlowRun[];
}): boolean | 'indeterminate' {
  const selectedOnPage = runs.filter((run) =>
    isSelected({ selection, runId: run.id }),
  ).length;
  if (selectedOnPage === 0) {
    return false;
  }
  return selectedOnPage === runs.length ? true : 'indeterminate';
}

function isEmpty(selection: RunsSelection): boolean {
  return selection.mode === 'some' && selection.rows.length === 0;
}

function knownRows({
  selection,
  runs,
}: {
  selection: RunsSelection;
  runs: FlowRun[];
}): SelectedRow[] {
  if (selection.mode === 'some') {
    return selection.rows;
  }
  return runs
    .filter((run) => !selection.excluded.includes(run.id))
    .map(toRow);
}

const EMPTY_SELECTION: RunsSelection = { mode: 'some', rows: [] };

export const runsSelection = {
  EMPTY: EMPTY_SELECTION,
  toRow,
  isSelected,
  toggle,
  selectPage,
  pageState,
  isEmpty,
  knownRows,
};

export type SelectedRow = {
  id: string;
  status: FlowRunStatus;
  flowId: string;
  flowVersionId: string;
};

export type RunsSelection =
  | { mode: 'some'; rows: SelectedRow[] }
  | { mode: 'all'; excluded: string[] };
