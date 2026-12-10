import {
  ConnectionOperation,
  ConnectionOperationType,
  DiffReleaseRequest,
  FlowProjectOperation,
  FlowProjectOperationType,
  ProjectReleaseType,
  ProjectSyncPlan,
  TableOperation,
  TableOperationType,
} from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { CircleAlert, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { FailureAlert } from '@/components/custom/failure-alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { internalErrorMessage } from '@/components/ui/sonner';
import { Textarea } from '@/components/ui/textarea';
import {
  projectReleaseApi,
  projectReleaseMutations,
} from '@/features/project-releases';
import { apiErrors } from '@/lib/api-errors';
import { cn } from '@/lib/utils';

export function ReleaseReviewDialog({
  request,
  sourceName,
  defaultName,
  onOpenChange,
  onApplied,
}: ReleaseReviewDialogProps) {
  const open = request !== null;
  // Once the user typed or changed the selection, only the dialog's buttons close it.
  const [dirty, setDirty] = useState(false);
  const keepOpenIfDirty = (event: Event) => {
    if (dirty) {
      event.preventDefault();
    }
  };
  const close = () => {
    setDirty(false);
    onOpenChange(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
    >
      <DialogContent
        className="flex max-h-[85dvh] max-w-[600px] flex-col gap-0 p-0"
        onEscapeKeyDown={keepOpenIfDirty}
        onInteractOutside={keepOpenIfDirty}
      >
        {request && (
          <ReleaseReview
            key={JSON.stringify(request)}
            request={request}
            sourceName={sourceName}
            defaultName={defaultName}
            onClose={close}
            onApplied={onApplied}
            onEdit={() => setDirty(true)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReleaseReview({
  request,
  sourceName,
  defaultName,
  onClose,
  onApplied,
  onEdit,
}: {
  request: DiffReleaseRequest;
  sourceName?: string;
  defaultName?: string;
  onClose: () => void;
  onApplied: () => void;
  onEdit: () => void;
}) {
  const {
    data: plan,
    isLoading,
    isError,
    error: diffError,
    refetch,
  } = useQuery({
    queryKey: ['project-release-diff', request],
    queryFn: () => projectReleaseApi.diff(request),
    staleTime: 0,
    gcTime: 0,
  });

  return (
    <>
      <DialogHeader className="shrink-0 px-6 pt-6 pb-4">
        <DialogTitle>
          {reviewTitle({ request, sourceName, defaultName })}
        </DialogTitle>
        <DialogDescription>
          {request.type === ProjectReleaseType.ROLLBACK
            ? t(
                'This project goes back to how it was in this release. Review what changes.',
              )
            : t('Review what changes in this project before you apply it.')}
        </DialogDescription>
      </DialogHeader>
      {isLoading && <ReviewSkeleton />}
      {isError && (
        <div className="flex flex-col gap-1 px-6 pb-6">
          <DataFetchErrorState
            entity={t('changes')}
            onRetry={() => refetch()}
            variant="inline"
          />
          {apiErrors.userFacingMessage(diffError, '') && (
            <p className="text-sm text-gray-11 break-words">
              {apiErrors.userFacingMessage(diffError, '')}
            </p>
          )}
        </div>
      )}
      {plan && !hasChanges(plan) && (
        <>
          <p className="px-6 pb-4 text-sm text-gray-11">
            {t('Nothing to change. This project already matches.')}
          </p>
          <DialogFooter className="px-6 pb-6">
            <Button variant="outline" onClick={onClose}>
              {t('Close')}
            </Button>
          </DialogFooter>
        </>
      )}
      {plan && hasChanges(plan) && (
        <ReleaseForm
          plan={plan}
          request={request}
          defaultName={defaultName}
          onClose={onClose}
          onApplied={onApplied}
          onEdit={onEdit}
        />
      )}
    </>
  );
}

function ReleaseForm({
  plan,
  request,
  defaultName,
  onClose,
  onApplied,
  onEdit,
}: {
  plan: ProjectSyncPlan;
  request: DiffReleaseRequest;
  defaultName?: string;
  onClose: () => void;
  onApplied: () => void;
  onEdit: () => void;
}) {
  const isRollback = request.type === ProjectReleaseType.ROLLBACK;
  const [name, setName] = useState(defaultName ?? '');
  const [description, setDescription] = useState('');
  const [nameError, setNameError] = useState(false);
  const [selectionError, setSelectionError] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(
    new Set(plan.flows.map((op) => op.flow.id)),
  );
  const {
    mutate: apply,
    isPending,
    error,
  } = projectReleaseMutations.useApplyRelease({
    onSuccess: () => {
      toast.success(isRollback ? t('Rolled back') : t('Release applied'));
      onApplied();
      onClose();
    },
  });
  const allSelected = selected.size === plan.flows.length;
  const flows = sortDeletedFirst(plan.flows, flowChange);
  const tables = sortDeletedFirst(plan.tables, tableChange);
  const losses = describeLosses({
    flows: flows.filter(
      ({ operation, change }) =>
        change.kind === 'deleted' && selected.has(operation.flow.id),
    ).length,
    tables: tables.filter(({ change }) => change.kind === 'deleted').length,
  });

  const submit = () => {
    const trimmed = name.trim();
    const missingName = trimmed === '';
    const nothingSelected = selected.size === 0 && plan.tables.length === 0;
    setNameError(missingName);
    setSelectionError(nothingSelected);
    if (missingName || nothingSelected) {
      return;
    }
    const base = {
      name: trimmed,
      description: description.trim() || null,
      selectedFlowsIds: Array.from(selected),
      projectId: request.projectId,
    };
    switch (request.type) {
      case ProjectReleaseType.GIT:
        apply({ ...base, type: request.type });
        break;
      case ProjectReleaseType.PROJECT:
        apply({
          ...base,
          type: request.type,
          targetProjectId: request.targetProjectId,
        });
        break;
      case ProjectReleaseType.ROLLBACK:
        apply({
          ...base,
          type: request.type,
          projectReleaseId: request.projectReleaseId,
        });
        break;
    }
  };

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto border-t border-gray-6 px-6 py-4">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="release-name">{t('Release name')}</Label>
            <Input
              id="release-name"
              value={name}
              autoFocus
              aria-invalid={nameError}
              aria-describedby={nameError ? 'release-name-error' : undefined}
              onChange={(e) => {
                setName(e.target.value);
                onEdit();
                if (nameError) {
                  setNameError(e.target.value.trim() === '');
                }
              }}
              placeholder={t('Billing flows, June')}
            />
            {nameError && (
              <p id="release-name-error" className="text-sm text-danger-11">
                {t('Give the release a name.')}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="release-description">
              {t('Description (optional)')}
            </Label>
            <Textarea
              id="release-description"
              value={description}
              rows={2}
              onChange={(e) => {
                setDescription(e.target.value);
                onEdit();
              }}
            />
          </div>
        </div>

        {losses && (
          <p
            role="status"
            className="flex items-start gap-2 rounded-lg bg-danger-2 px-3 py-2 text-sm text-danger-11"
          >
            <Trash2 className="mt-0.5 size-4 shrink-0" />
            {isRollback
              ? t('Rolling back deletes {items}.', { items: losses })
              : t('This release deletes {items}.', { items: losses })}
          </p>
        )}

        {plan.tables.length > 0 && (
          <ChangeSection
            title={t('Tables')}
            meta={t('{count, plural, =1 {1 change} other {# changes}}', {
              count: plan.tables.length,
            })}
            note={t('Table changes are always included.')}
          >
            {tables.map(({ operation, change }) => (
              <li
                key={operation.tableState.externalId}
                className={cn(
                  'flex min-h-9 items-center px-2',
                  change.kind === 'deleted' && 'bg-danger-2',
                )}
              >
                <ChangeRow {...change} />
              </li>
            ))}
          </ChangeSection>
        )}

        {plan.flows.length > 0 && (
          <ChangeSection
            title={t('Flows')}
            meta={t('{selected} of {total} selected', {
              selected: selected.size,
              total: plan.flows.length,
            })}
            action={
              <label className="flex items-center gap-2 text-sm text-gray-11">
                <Checkbox
                  checked={
                    allSelected
                      ? true
                      : selected.size > 0
                      ? 'indeterminate'
                      : false
                  }
                  onCheckedChange={(checked) => {
                    setSelectionError(false);
                    onEdit();
                    setSelected(
                      new Set(
                        checked ? plan.flows.map((op) => op.flow.id) : [],
                      ),
                    );
                  }}
                />
                {t('Select all')}
              </label>
            }
          >
            {flows.map(({ operation, change }) => (
              <li key={operation.flow.id}>
                <label
                  className={cn(
                    'flex min-h-9 cursor-pointer items-center gap-3 px-2',
                    change.kind === 'deleted'
                      ? 'bg-danger-2 hover:bg-danger-3'
                      : 'hover:bg-gray-2',
                  )}
                >
                  <Checkbox
                    checked={selected.has(operation.flow.id)}
                    onCheckedChange={(checked) => {
                      setSelectionError(false);
                      onEdit();
                      const next = new Set(selected);
                      if (checked) {
                        next.add(operation.flow.id);
                      } else {
                        next.delete(operation.flow.id);
                      }
                      setSelected(next);
                    }}
                  />
                  <ChangeRow {...change} />
                </label>
              </li>
            ))}
          </ChangeSection>
        )}

        {plan.connections.length > 0 && (
          <ChangeSection
            title={t('Connections')}
            meta={t('{count, plural, =1 {1 change} other {# changes}}', {
              count: plan.connections.length,
            })}
            note={t(
              'New connections arrive as Not connected. Reconnect them after the release.',
            )}
          >
            {plan.connections.map((operation) => (
              <li
                key={operation.connectionState.externalId}
                className="flex min-h-9 items-center px-2"
              >
                <ChangeRow {...connectionChange(operation)} />
              </li>
            ))}
          </ChangeSection>
        )}

        {plan.errors.length > 0 && (
          <ChangeSection
            title={t("Can't be applied")}
            meta={t('{count, plural, =1 {1 flow} other {# flows}}', {
              count: plan.errors.length,
            })}
          >
            {plan.errors.map((syncError) => (
              <li
                key={syncError.flowId}
                className="flex items-start gap-2 px-2 py-2 text-sm text-gray-12"
              >
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning-11" />
                <span className="min-w-0 break-words">{syncError.message}</span>
              </li>
            ))}
          </ChangeSection>
        )}
      </div>

      <div className="flex shrink-0 flex-col gap-3 border-t border-gray-6 px-6 py-4">
        {selectionError && (
          <p className="text-sm text-danger-11">
            {t('Select at least one flow to include.')}
          </p>
        )}
        {error && (
          <FailureAlert
            reason={apiErrors.userFacingMessage(error, internalErrorMessage())}
          />
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button
            type="submit"
            loading={isPending}
            variant={losses ? 'destructive' : 'default'}
          >
            {submitLabel({ isRollback, losses })}
          </Button>
        </DialogFooter>
      </div>
    </form>
  );
}

function ChangeSection({
  title,
  meta,
  note,
  action,
  children,
}: {
  title: string;
  meta: string;
  note?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-4">
        <h3 className="text-sm font-medium text-gray-12">
          {title}{' '}
          <span className="font-normal text-gray-11 tabular-nums">
            · {meta}
          </span>
        </h3>
        {action}
      </div>
      {note && <p className="text-xs text-gray-11">{note}</p>}
      <ul className="divide-y divide-gray-6 border-y border-gray-6">
        {children}
      </ul>
    </section>
  );
}

function ChangeRow({ name, kind, detail }: Change) {
  const { label, Icon, tone } = KIND_LOOK[kind]();
  return (
    <span className="flex min-w-0 flex-1 items-center justify-between gap-3 text-sm">
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-gray-12" title={name}>
          {name}
        </span>
        {detail && (
          <span className="truncate text-xs text-gray-11" title={detail}>
            {detail}
          </span>
        )}
      </span>
      <span className={cn('flex shrink-0 items-center gap-1 text-xs', tone)}>
        <Icon className="size-3.5" />
        {label}
      </span>
    </span>
  );
}

function ReviewSkeleton() {
  return (
    <div className="flex flex-col gap-3 border-t border-gray-6 px-6 py-4">
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
    </div>
  );
}

function reviewTitle({
  request,
  sourceName,
  defaultName,
}: {
  request: DiffReleaseRequest;
  sourceName?: string;
  defaultName?: string;
}) {
  switch (request.type) {
    case ProjectReleaseType.GIT:
      return t('Create release from Git');
    case ProjectReleaseType.PROJECT:
      return sourceName
        ? t('Create release from {project}', { project: sourceName })
        : t('Create release from another project');
    case ProjectReleaseType.ROLLBACK:
      return t('Roll back to "{name}"?', { name: defaultName ?? '' });
  }
}

function submitLabel({
  isRollback,
  losses,
}: {
  isRollback: boolean;
  losses: string | null;
}) {
  if (!losses) {
    return isRollback ? t('Roll back') : t('Apply release');
  }
  return isRollback
    ? t('Roll back · deletes {items}', { items: losses })
    : t('Apply release · deletes {items}', { items: losses });
}

function describeLosses({
  flows,
  tables,
}: {
  flows: number;
  tables: number;
}): string | null {
  if (flows > 0 && tables > 0) {
    return t(
      '{flows, plural, =1 {1 flow} other {# flows}} and {tables, plural, =1 {1 table} other {# tables}}',
      { flows, tables },
    );
  }
  if (flows > 0) {
    return t('{count, plural, =1 {1 flow} other {# flows}}', { count: flows });
  }
  if (tables > 0) {
    return t('{count, plural, =1 {1 table} other {# tables}}', {
      count: tables,
    });
  }
  return null;
}

const KIND_ORDER: Record<ChangeKind, number> = {
  deleted: 0,
  changed: 1,
  new: 2,
};

function sortDeletedFirst<T>(operations: T[], toChange: (op: T) => Change) {
  return operations
    .map((operation) => ({ operation, change: toChange(operation) }))
    .sort((a, b) => KIND_ORDER[a.change.kind] - KIND_ORDER[b.change.kind]);
}

function hasChanges(plan: ProjectSyncPlan) {
  return plan.flows.length > 0 || plan.tables.length > 0;
}

function flowChange(operation: FlowProjectOperation): Change {
  switch (operation.type) {
    case FlowProjectOperationType.CREATE_FLOW:
      return { name: operation.flow.displayName, kind: 'new' };
    case FlowProjectOperationType.DELETE_FLOW:
      return { name: operation.flow.displayName, kind: 'deleted' };
    case FlowProjectOperationType.UPDATE_FLOW:
      return {
        name: operation.flow.displayName,
        kind: 'changed',
        detail:
          operation.targetFlow.displayName !== operation.flow.displayName
            ? t('Renamed from {name}', {
                name: operation.targetFlow.displayName,
              })
            : undefined,
      };
  }
}

function tableChange(operation: TableOperation): Change {
  switch (operation.type) {
    case TableOperationType.CREATE_TABLE:
      return { name: operation.tableState.name, kind: 'new' };
    case TableOperationType.DELETE_TABLE:
      return { name: operation.tableState.name, kind: 'deleted' };
    case TableOperationType.UPDATE_TABLE:
      return {
        name: operation.newTableState.name,
        kind: 'changed',
        detail:
          operation.newTableState.name !== operation.tableState.name
            ? t('Renamed from {name}', { name: operation.tableState.name })
            : undefined,
      };
  }
}

function connectionChange(operation: ConnectionOperation): Change {
  switch (operation.type) {
    case ConnectionOperationType.CREATE_CONNECTION:
      return {
        name: operation.connectionState.displayName,
        kind: 'new',
        detail: t('Not connected'),
      };
    case ConnectionOperationType.UPDATE_CONNECTION:
      return {
        name: operation.newConnectionState.displayName,
        kind: 'changed',
        detail: t('Renamed from {name}', {
          name: operation.connectionState.displayName,
        }),
      };
  }
}

const KIND_LOOK: Record<
  ChangeKind,
  () => { label: string; Icon: typeof Plus; tone: string }
> = {
  new: () => ({ label: t('New'), Icon: Plus, tone: 'text-success-11' }),
  changed: () => ({ label: t('Changed'), Icon: Pencil, tone: 'text-gray-11' }),
  deleted: () => ({
    label: t('Deleted'),
    Icon: Trash2,
    tone: 'text-danger-11',
  }),
};

type ChangeKind = 'new' | 'changed' | 'deleted';

type Change = {
  name: string;
  kind: ChangeKind;
  detail?: string;
};

type ReleaseReviewDialogProps = {
  request: DiffReleaseRequest | null;
  sourceName?: string;
  defaultName?: string;
  onOpenChange: (open: boolean) => void;
  onApplied: () => void;
};
