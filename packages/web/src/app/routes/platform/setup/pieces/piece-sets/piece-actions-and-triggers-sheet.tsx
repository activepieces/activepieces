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

import { AdminEmpty, adminLayout } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { SearchInput } from '@/components/custom/search-input';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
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
import { pieceSetMutations } from '@/features/piece-sets';
import {
  ActionClassificationBadge,
  PieceIcon,
  piecesHooks,
} from '@/features/pieces';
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
import { useLiveFlowsInSet } from './piece-set-projects-sheet';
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
  const visibleTriggers = filterBySearch({ components: triggers, search });
  const visibleActions = filterBySearch({ components: actions, search });
  const isSearching = search.trim().length > 0;
  const hasVisibleComponents =
    visibleTriggers.length > 0 || visibleActions.length > 0;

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
              <AdminEmpty title={t('No actions or triggers found')} />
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
                      placeholder={t('searchTriggersAndActionsCount', {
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
                {liveFlowCounts.isError && (
                  <DataFetchErrorState
                    variant="inline"
                    entity={t('flow usage')}
                    onRetry={liveFlowCounts.refetch}
                  />
                )}
                {hasVisibleComponents ? (
                  <div className="flex flex-col rounded-lg border divide-y overflow-hidden">
                    {visibleTriggers.length > 0 && (
                      <FormField
                        control={form.control}
                        name="selectedTriggers"
                        render={({ field }) => (
                          <ComponentsGroup
                            title={t('Triggers')}
                            subtitle={t('Events that start a flow')}
                            visibleComponents={visibleTriggers}
                            isSearching={isSearching}
                            open={openGroup === 'triggers'}
                            onOpenChange={(open) =>
                              setOpenGroup(open ? 'triggers' : null)
                            }
                            showCheckboxes={isCustom}
                            showClassification={false}
                            checkedNames={field.value}
                            savedNames={savedValues.selectedTriggers}
                            liveFlowCounts={liveFlowCounts.counts}
                            requiredNames={[]}
                            onChange={field.onChange}
                            allNames={triggerNames}
                          />
                        )}
                      />
                    )}
                    {visibleActions.length > 0 && (
                      <FormField
                        control={form.control}
                        name="selectedActions"
                        render={({ field }) => (
                          <ComponentsGroup
                            title={t('Actions')}
                            subtitle={t('Steps that run in a flow')}
                            visibleComponents={visibleActions}
                            isSearching={isSearching}
                            open={openGroup === 'actions'}
                            onOpenChange={(open) =>
                              setOpenGroup(open ? 'actions' : null)
                            }
                            showCheckboxes={isCustom}
                            showClassification={true}
                            checkedNames={field.value}
                            savedNames={savedValues.selectedActions}
                            liveFlowCounts={liveFlowCounts.counts}
                            requiredNames={requiredActionNames}
                            onChange={field.onChange}
                            allNames={actionNames}
                          />
                        )}
                      />
                    )}
                  </div>
                ) : (
                  <AdminEmpty title={t('No actions or triggers found')} />
                )}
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
          label: t('All actions & triggers'),
          description: t('Builders can use everything'),
        },
        {
          value: 'selected',
          label: t('Custom'),
          description: t(
            'You pick below · {count} of {total} on. New actions and triggers stay off.',
            {
              count: checkedCount,
              total: totalCount,
            },
          ),
        },
      ]}
      onChange={onChange}
    />
  );
}

function ComponentsGroup({
  title,
  subtitle,
  visibleComponents,
  isSearching,
  open,
  onOpenChange,
  showCheckboxes,
  showClassification,
  checkedNames,
  savedNames,
  liveFlowCounts,
  requiredNames,
  allNames,
  onChange,
}: {
  title: string;
  subtitle: string;
  visibleComponents: ActionOrTrigger[];
  isSearching: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  showCheckboxes: boolean;
  showClassification: boolean;
  checkedNames: string[];
  savedNames: string[];
  liveFlowCounts: Record<string, number>;
  requiredNames: string[];
  allNames: string[];
  onChange: (names: string[]) => void;
}) {
  const visibleNames = visibleComponents.map((component) => component.name);
  const isOpen = open || isSearching;
  return (
    <Collapsible open={isOpen} onOpenChange={onOpenChange}>
      <div className="flex items-center gap-3 px-4">
        {showCheckboxes && (
          <Checkbox
            aria-label={t('Select all {group}', { group: title })}
            checked={pieceSetInclusionUtils.determineSelectionCheckboxState({
              checkedCount: visibleNames.filter((name) =>
                checkedNames.includes(name),
              ).length,
              totalCount: visibleNames.length,
            })}
            onCheckedChange={() =>
              onChange(
                pieceSetInclusionUtils.toggleAllVisible({
                  checkedNames,
                  allNames,
                  visibleNames,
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
              showClassification={showClassification}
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
  showClassification,
  checked,
  wasSaved,
  liveFlowCount,
  required,
  onToggle,
}: {
  component: ActionOrTrigger;
  showCheckbox: boolean;
  showClassification: boolean;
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
          <TextWithTooltip tooltipMessage={component.displayName}>
            <span className="min-w-0 truncate text-sm">
              {component.displayName}
            </span>
          </TextWithTooltip>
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
        {showClassification && (
          <ActionClassificationBadge
            classification={component.classification}
          />
        )}
      </div>
      {showUntickHint && (
        <Alert variant="warning">
          <CircleAlert />
          <AlertDescription>
            {t("Live flows keep running. New steps can't use it.")}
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
}): LiveFlowCounts {
  const { flows, isError, refetch } = useLiveFlowsInSet({
    pieceName,
    pieceSet,
    enabled: true,
  });
  return {
    counts: flows
      .flatMap((flow) => flow.actionNames)
      .reduce<Record<string, number>>(
        (counts, name) => ({ ...counts, [name]: (counts[name] ?? 0) + 1 }),
        {},
      ),
    isError,
    refetch,
  };
}

function filterBySearch({
  components,
  search,
}: {
  components: ActionOrTrigger[];
  search: string;
}): ActionOrTrigger[] {
  const query = search.trim().toLowerCase();
  if (query.length === 0) {
    return components;
  }
  return components.filter((component) =>
    component.displayName.toLowerCase().includes(query),
  );
}

type ActionOrTrigger = ActionBase | TriggerBase;

type LiveFlowCounts = {
  counts: Record<string, number>;
  isError: boolean;
  refetch: () => Promise<unknown>;
};

type GroupId = 'actions' | 'triggers';

type PieceActionsAndTriggersSheetProps = {
  pieceName: string;
  pieceDisplayName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pieceSet: PieceSet;
};
