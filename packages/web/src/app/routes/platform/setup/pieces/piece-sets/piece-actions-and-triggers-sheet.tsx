import {
  ActionBase,
  PieceMetadataModel,
  TriggerBase,
} from '@activepieces/pieces-framework';
import { PieceSet } from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { t } from 'i18next';
import { ChevronDown, CircleAlert, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { adminLayout } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { SearchInput } from '@/components/custom/search-input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Form, FormField } from '@/components/ui/form';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  pieceSetMutations,
  pieceSetQueries,
  pieceSetUtils,
  pieceUsageQueries,
} from '@/features/piece-sets';
import { PieceIcon, piecesHooks } from '@/features/pieces';
import { ACTION_CLASSIFICATION_BADGES } from '@/features/pieces/utils/action-classification';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { cn } from '@/lib/utils';

import { ConfirmExcludingRequiredActionsDialog } from './confirm-excluding-required-actions';
import { ModeRadioCards } from './mode-radio-cards';
import {
  pieceActionsAndTriggersForm,
  PieceActionsAndTriggersFormSchema,
  PieceActionsAndTriggersFormValues,
  IncludeMode,
  QuickSelect,
} from './piece-actions-and-triggers-form';
import { pieceSetInclusionUtils } from './piece-set-inclusion-utils';
import { RemovePieceFromSetDialog } from './remove-piece-from-set-dialog';

export const PieceActionsAndTriggersSheet = ({
  pieceName,
  pieceDisplayName,
  open,
  onOpenChange,
  pieceSet,
}: PieceActionsAndTriggersSheetProps) => {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className={cn(adminLayout.sheet.md, 'flex flex-col p-0')}>
        <PieceActionsAndTriggersSheetBody
          key={pieceName}
          pieceName={pieceName}
          pieceDisplayName={pieceDisplayName}
          pieceSet={pieceSet}
          onClose={() => onOpenChange(false)}
        />
      </SheetContent>
    </Sheet>
  );
};

PieceActionsAndTriggersSheet.displayName = 'PieceActionsAndTriggersSheet';

function PieceActionsAndTriggersSheetBody({
  pieceName,
  pieceDisplayName,
  pieceSet,
  onClose,
}: {
  pieceName: string;
  pieceDisplayName: string;
  pieceSet: PieceSet;
  onClose: () => void;
}) {
  const { pieceModel, isLoading, refetch } = piecesHooks.usePiece({
    name: pieceName,
  });

  return (
    <>
      <SheetHeader className="px-6 py-4 border-b shrink-0 flex-row items-center gap-3 space-y-0">
        <PieceIcon
          size="lg"
          border={true}
          displayName={pieceDisplayName}
          logoUrl={pieceModel?.logoUrl}
          showTooltip={false}
        />
        <div className="flex flex-col gap-0.5 min-w-0">
          <SheetTitle className="text-base">{pieceDisplayName}</SheetTitle>
          <SheetDescription>
            {t('What builders and AI agents in {set} can use', {
              set: pieceSet.name,
            })}
          </SheetDescription>
        </div>
      </SheetHeader>
      {isLoading ? (
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="size-8 animate-spin text-gray-11" />
        </div>
      ) : !pieceModel ? (
        <DataFetchErrorState
          entity={t('actions and triggers')}
          onRetry={refetch}
        />
      ) : (
        <PieceActionsAndTriggersEditor
          piece={pieceModel}
          pieceName={pieceName}
          pieceDisplayName={pieceDisplayName}
          pieceSet={pieceSet}
          onClose={onClose}
        />
      )}
    </>
  );
}

function PieceActionsAndTriggersEditor({
  piece,
  pieceName,
  pieceDisplayName,
  pieceSet,
  onClose,
}: {
  piece: PieceMetadataModel;
  pieceName: string;
  pieceDisplayName: string;
  pieceSet: PieceSet;
  onClose: () => void;
}) {
  const actions = Object.values(piece.actions);
  const triggers = Object.values(piece.triggers);
  const actionNames = actions.map((action) => action.name);
  const triggerNames = triggers.map((trigger) => trigger.name);
  const defaultValues = pieceActionsAndTriggersForm.buildDefaultValues({
    pieceSet,
    pieceName,
    actionNames,
    triggerNames,
  });
  const form = useForm<PieceActionsAndTriggersFormValues>({
    resolver: zodResolver(PieceActionsAndTriggersFormSchema),
    defaultValues,
    mode: 'onChange',
  });
  const [savedValues] = useState(defaultValues);
  const [openGroup, setOpenGroup] = useState<GroupId | null>(
    actions.length > 0 ? 'actions' : 'triggers',
  );
  const [search, setSearch] = useState('');
  const [
    showRequiredActionWillBeExcludedConfirmationDialog,
    setShowRequiredActionWillBeExcludedConfirmationDialog,
  ] = useState(false);
  const [showRemoveDialog, setShowRemoveDialog] = useState(false);
  const { mutate: updatePieceSet, isPending } =
    pieceSetMutations.useUpdatePieceSet();
  const values = form.watch();
  const request = pieceActionsAndTriggersForm.toUpdateRequest({
    values,
    pieceName,
  });
  const requiredActionNames =
    pieceSet.config.requiredActions.actions[pieceName] ?? [];
  const requiredActions = requiredActionNames.map((name) => ({
    name,
    displayName: piece.actions[name]?.displayName ?? name,
  }));
  const isDirty = form.formState.isDirty;
  const isCustom = values.mode === 'selected';
  const hasClassification = [...actions, ...triggers].some(
    (component) => component.classification !== undefined,
  );

  const updateAndClose = () =>
    updatePieceSet({ id: pieceSet.id, request }, { onSuccess: onClose });

  const save = () => {
    if (
      pieceSetInclusionUtils.hasExcludedRequiredActions({ pieceSet, request })
    ) {
      setShowRequiredActionWillBeExcludedConfirmationDialog(true);
      return;
    }
    updateAndClose();
  };

  const applyQuickSelect = (quickSelect: QuickSelect) => {
    form.setValue(
      'selectedActions',
      pieceActionsAndTriggersForm.pickNamesForQuickSelect({
        components: actions,
        quickSelect,
        requiredNames: requiredActionNames,
      }),
      { shouldDirty: true },
    );
    form.setValue(
      'selectedTriggers',
      pieceActionsAndTriggersForm.pickNamesForQuickSelect({
        components: triggers,
        quickSelect,
        requiredNames: [],
      }),
      { shouldDirty: true },
    );
  };

  const liveFlowCounts = useLiveFlowCountsByComponent({ pieceName, pieceSet });
  const isEmpty = actions.length === 0 && triggers.length === 0;
  const checkedCount =
    values.selectedActions.length + values.selectedTriggers.length;
  const totalCount = actionNames.length + triggerNames.length;

  return (
    <>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(save)}
          className="flex flex-1 flex-col min-h-0"
        >
          <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-6">
            <FormField
              control={form.control}
              name="mode"
              render={({ field }) => (
                <ModeCards
                  mode={field.value}
                  onChange={field.onChange}
                  checkedCount={checkedCount}
                  totalCount={totalCount}
                />
              )}
            />
            {isEmpty ? (
              <div className="flex items-center justify-center py-10 text-sm text-gray-11">
                {t('No actions or triggers found')}
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold">
                    {t('Actions and triggers')}
                  </span>
                  <div className="w-56 shrink-0">
                    <SearchInput
                      value={search}
                      onChange={setSearch}
                      placeholder={t('Search {count} actions', {
                        count: totalCount,
                      })}
                    />
                  </div>
                </div>
                {isCustom && hasClassification && (
                  <div className="flex items-center gap-4">
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      onClick={() => applyQuickSelect('readOnly')}
                    >
                      {t('Select read only')}
                    </Button>
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      onClick={() => applyQuickSelect('exceptDestructive')}
                    >
                      {t('Select all except destructive')}
                    </Button>
                  </div>
                )}
                <div className="flex flex-col rounded-lg border divide-y overflow-hidden">
                  {triggers.length > 0 && (
                    <FormField
                      control={form.control}
                      name="selectedTriggers"
                      render={({ field }) => (
                        <ComponentsGroup
                          title={t('Triggers')}
                          subtitle={t('Events that start a flow')}
                          components={triggers}
                          search={search}
                          open={openGroup === 'triggers'}
                          onOpenChange={(open) =>
                            setOpenGroup(open ? 'triggers' : null)
                          }
                          showCheckboxes={isCustom}
                          checkedNames={field.value}
                          savedNames={savedValues.selectedTriggers}
                          liveFlowCounts={liveFlowCounts}
                          requiredNames={[]}
                          onChange={field.onChange}
                          allNames={triggerNames}
                        />
                      )}
                    />
                  )}
                  {actions.length > 0 && (
                    <FormField
                      control={form.control}
                      name="selectedActions"
                      render={({ field }) => (
                        <ComponentsGroup
                          title={t('Actions')}
                          subtitle={t('Steps that run in a flow')}
                          components={actions}
                          search={search}
                          open={openGroup === 'actions'}
                          onOpenChange={(open) =>
                            setOpenGroup(open ? 'actions' : null)
                          }
                          showCheckboxes={isCustom}
                          checkedNames={field.value}
                          savedNames={savedValues.selectedActions}
                          liveFlowCounts={liveFlowCounts}
                          requiredNames={requiredActionNames}
                          onChange={field.onChange}
                          allNames={actionNames}
                        />
                      )}
                    />
                  )}
                </div>
                <p className="text-xs text-gray-11">
                  {t('AI agents can use every action of this piece.')}
                </p>
              </div>
            )}
          </div>
          <div className="px-6 py-4 border-t shrink-0 flex items-center gap-2">
            <Button
              type="button"
              variant="link"
              className="mr-auto text-danger-11"
              onClick={() => setShowRemoveDialog(true)}
              disabled={isPending}
            >
              {t('Remove {piece} from this set', { piece: pieceDisplayName })}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isPending}
            >
              {t('Cancel')}
            </Button>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex">
                  <Button
                    {...adminControl(AdminControl.PIECE_SETS_COMPONENTS_SUBMIT)}
                    type="submit"
                    disabled={!isDirty || isPending}
                    loading={isPending}
                  >
                    {t('Save')}
                  </Button>
                </span>
              </TooltipTrigger>
              {!isDirty && <TooltipContent>{t('No changes')}</TooltipContent>}
            </Tooltip>
          </div>
        </form>
      </Form>
      <ConfirmExcludingRequiredActionsDialog
        excludedRequiredActions={
          showRequiredActionWillBeExcludedConfirmationDialog
            ? pieceSetInclusionUtils.findExcludedRequiredActions({
                pieceSet,
                request,
              })
            : null
        }
        reason="excludeActions"
        onConfirm={() => {
          setShowRequiredActionWillBeExcludedConfirmationDialog(false);
          updateAndClose();
        }}
        onCancel={() =>
          setShowRequiredActionWillBeExcludedConfirmationDialog(false)
        }
      />
      <RemovePieceFromSetDialog
        open={showRemoveDialog}
        onOpenChange={setShowRemoveDialog}
        onRemoved={() => {
          setShowRemoveDialog(false);
          onClose();
        }}
        pieceSet={pieceSet}
        pieceName={pieceName}
        pieceDisplayName={pieceDisplayName}
        requiredActions={requiredActions}
      />
    </>
  );
}

function ModeCards({
  mode,
  onChange,
  checkedCount,
  totalCount,
}: {
  mode: IncludeMode;
  onChange: (mode: IncludeMode) => void;
  checkedCount: number;
  totalCount: number;
}) {
  return (
    <ModeRadioCards
      value={mode}
      options={[
        {
          value: 'all',
          label: t('All actions'),
          description: t('Builders can use everything'),
        },
        {
          value: 'selected',
          label: t('Custom'),
          description: t('You pick below · {count} of {total} on', {
            count: checkedCount,
            total: totalCount,
          }),
        },
      ]}
      onChange={onChange}
    />
  );
}

function ComponentsGroup({
  title,
  subtitle,
  components,
  search,
  open,
  onOpenChange,
  showCheckboxes,
  checkedNames,
  savedNames,
  liveFlowCounts,
  requiredNames,
  allNames,
  onChange,
}: {
  title: string;
  subtitle: string;
  components: (ActionBase | TriggerBase)[];
  search: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  showCheckboxes: boolean;
  checkedNames: string[];
  savedNames: string[];
  liveFlowCounts: Record<string, number>;
  requiredNames: string[];
  allNames: string[];
  onChange: (names: string[]) => void;
}) {
  const query = search.trim().toLowerCase();
  const visibleComponents =
    query.length === 0
      ? components
      : components.filter((component) =>
          component.displayName.toLowerCase().includes(query),
        );
  if (visibleComponents.length === 0) {
    return null;
  }
  const isOpen = open || query.length > 0;
  return (
    <Collapsible open={isOpen} onOpenChange={onOpenChange}>
      <div className="flex items-center gap-3 px-4">
        {showCheckboxes && (
          <Checkbox
            aria-label={t('Select all {group}', { group: title })}
            checked={pieceSetInclusionUtils.determineSelectionCheckboxState({
              checkedCount: checkedNames.length,
              totalCount: allNames.length,
            })}
            onCheckedChange={() =>
              onChange(
                pieceActionsAndTriggersForm.toggleAllInGroup({
                  checkedNames,
                  allNames,
                  requiredNames,
                }),
              )
            }
          />
        )}
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="flex flex-1 min-w-0 items-center gap-3 py-3 text-left"
          >
            <span className="flex flex-1 min-w-0 flex-col gap-0.5">
              <span className="text-sm font-medium">{title}</span>
              <span className="text-xs text-gray-11">{subtitle}</span>
            </span>
            {showCheckboxes && (
              <span className="shrink-0 text-xs text-gray-11">
                {t('{count} of {total} on', {
                  count: checkedNames.length,
                  total: allNames.length,
                })}
              </span>
            )}
            <ChevronDown
              className={cn(
                'size-4 shrink-0 text-gray-11 transition-transform',
                isOpen && 'rotate-180',
              )}
            />
          </button>
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent>
        <div className="flex flex-col divide-y border-t">
          {visibleComponents.map((component) => (
            <ComponentRow
              key={component.name}
              component={component}
              showCheckbox={showCheckboxes}
              checked={checkedNames.includes(component.name)}
              wasSaved={savedNames.includes(component.name)}
              liveFlowCount={liveFlowCounts[component.name] ?? 0}
              required={requiredNames.includes(component.name)}
              onToggle={() =>
                onChange(
                  pieceActionsAndTriggersForm.toggleName({
                    checkedNames,
                    allNames,
                    name: component.name,
                  }),
                )
              }
            />
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function ComponentRow({
  component,
  showCheckbox,
  checked,
  wasSaved,
  liveFlowCount,
  required,
  onToggle,
}: {
  component: ActionBase | TriggerBase;
  showCheckbox: boolean;
  checked: boolean;
  wasSaved: boolean;
  liveFlowCount: number;
  required: boolean;
  onToggle: () => void;
}) {
  const isUnticked = showCheckbox && !checked;
  const showUntickHint = isUnticked && wasSaved && liveFlowCount > 0;
  return (
    <div className="flex flex-col gap-2 py-2.5 pl-11 pr-4">
      <div className="flex items-center gap-3">
        <label
          className={cn(
            'flex flex-1 min-w-0 items-center gap-3',
            showCheckbox && !(required && checked) && 'cursor-pointer',
          )}
        >
          {showCheckbox &&
            (required && checked ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">
                    <Checkbox checked={true} disabled={true} />
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  {t(
                    'Required actions stay on. Remove it from required actions first.',
                  )}
                </TooltipContent>
              </Tooltip>
            ) : (
              <Checkbox checked={checked} onCheckedChange={onToggle} />
            ))}
          <span className="truncate text-sm">{component.displayName}</span>
        </label>
        {liveFlowCount > 0 && (
          <span
            className={cn(
              'shrink-0 text-xs',
              isUnticked ? 'text-warning-11' : 'text-gray-11',
            )}
          >
            {t('In {count, plural, one {# flow} other {# flows}}', {
              count: liveFlowCount,
            })}
          </span>
        )}
        {required && (
          <Badge variant="info" className="shrink-0">
            {t('Required action')}
          </Badge>
        )}
        {component.classification && (
          <Badge
            variant={
              component.classification === 'DESTRUCTIVE'
                ? 'destructive'
                : 'secondary'
            }
            className="shrink-0"
          >
            {ACTION_CLASSIFICATION_BADGES[component.classification].label()}
          </Badge>
        )}
      </div>
      {showUntickHint && (
        <Alert variant="warning">
          <CircleAlert />
          <AlertDescription>
            {t("Live flows keep running. New steps can't add the action.")}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function useLiveFlowCountsByComponent({
  pieceName,
  pieceSet,
}: {
  pieceName: string;
  pieceSet: PieceSet;
}): Record<string, number> {
  const { data: usage } = pieceUsageQueries.usePieceUsage({
    pieceName,
    enabled: true,
  });
  const { projects } = pieceSetQueries.usePlatformProjects();
  const setProjectIds = new Set(
    projects
      .filter((project) => pieceSetUtils.isProjectInSet({ pieceSet, project }))
      .map((project) => project.id),
  );
  const liveFlows = (usage?.flows ?? []).filter(
    (flow) => flow.published && setProjectIds.has(flow.projectId),
  );
  return liveFlows
    .flatMap((flow) => flow.actionNames)
    .reduce<Record<string, number>>(
      (counts, name) => ({ ...counts, [name]: (counts[name] ?? 0) + 1 }),
      {},
    );
}

type GroupId = 'actions' | 'triggers';

type PieceActionsAndTriggersSheetProps = {
  pieceName: string;
  pieceDisplayName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pieceSet: PieceSet;
};
