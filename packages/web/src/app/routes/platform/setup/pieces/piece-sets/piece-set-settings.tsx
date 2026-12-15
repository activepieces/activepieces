import {
  PieceSelectionMode,
  PieceSet,
  ProjectWithLimits,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronRight, ChevronsUpDown } from 'lucide-react';
import { ComponentProps, ReactNode, useState } from 'react';
import { toast } from 'sonner';

import {
  AdminSection,
  SettingsPanel,
  SettingsRow,
} from '@/app/components/admin';
import { CopyButton } from '@/components/custom/clipboard/copy-button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { pieceSetMutations, pieceSetUtils } from '@/features/piece-sets';
import { piecesHooks } from '@/features/pieces';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { cn } from '@/lib/utils';

import { pieceSetInclusionUtils } from './piece-set-inclusion-utils';
import {
  PieceSetProjectsSheet,
  usePieceSetAssignedProjects,
} from './piece-set-projects-sheet';
import {
  RequiredActionsSheet,
  useRequiredActionsSummary,
} from './required-actions-sheet';

export const PieceSetSettings = ({ pieceSet }: { pieceSet: PieceSet }) => {
  const { platform } = platformHooks.useCurrentPlatform();
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [requiredActionsOpen, setRequiredActionsOpen] = useState(false);
  const {
    projects,
    isLoading: projectsLoading,
    isLoadingError: projectsFailedToLoad,
  } = usePieceSetAssignedProjects(pieceSet);
  const requiredActionsSummary = useRequiredActionsSummary(pieceSet);

  return (
    <AdminSection title={t('Settings')}>
      <SettingsPanel flush>
        <SettingsRow
          className={interactiveRowClass}
          title={
            <RowButton
              {...adminControl(AdminControl.PIECE_SETS_PROJECTS_OPEN)}
              data-testid="piece-set-projects-button"
              onClick={() => setProjectsOpen(true)}
            >
              {t('Projects')}
            </RowButton>
          }
          value={projectsSummary({
            projects,
            isLoading: projectsLoading,
            failedToLoad: projectsFailedToLoad,
          })}
        >
          <ChevronRight className="size-4 text-gray-11" />
        </SettingsRow>
        <PiecesModeRow pieceSet={pieceSet} />
        <SettingsRow
          className={interactiveRowClass}
          title={
            <RowButton
              data-testid="piece-set-required-actions-button"
              onClick={() => setRequiredActionsOpen(true)}
            >
              {t('Required actions')}
            </RowButton>
          }
          value={requiredActionsSummary}
        >
          <ChevronRight className="size-4 text-gray-11" />
        </SettingsRow>
        {platform.plan.embeddingEnabled && (
          <SettingsRow
            title={t('Embed key')}
            value={
              pieceSet.key ? (
                <span className="font-mono">{pieceSet.key}</span>
              ) : (
                t('None')
              )
            }
          >
            {pieceSet.key && (
              <CopyButton
                value={pieceSet.key}
                variant="ghost"
                size="icon-sm"
                aria-label={t('Copy embed key')}
              />
            )}
          </SettingsRow>
        )}
      </SettingsPanel>
      <PieceSetProjectsSheet
        pieceSet={pieceSet}
        open={projectsOpen}
        onOpenChange={setProjectsOpen}
      />
      <RequiredActionsSheet
        pieceSet={pieceSet}
        open={requiredActionsOpen}
        onOpenChange={setRequiredActionsOpen}
      />
    </AdminSection>
  );
};

function projectsSummary({
  projects,
  isLoading,
  failedToLoad,
}: {
  projects: ProjectWithLimits[];
  isLoading: boolean;
  failedToLoad: boolean;
}): ReactNode {
  if (isLoading) {
    return <Skeleton className="h-4 w-40" />;
  }
  if (failedToLoad) {
    return t("Couldn't load {entity}", { entity: t('projects') });
  }
  return pieceSetUtils.summarizeProjectNames(
    projects.map((project) => project.displayName),
  );
}

function PiecesModeRow({ pieceSet }: { pieceSet: PieceSet }) {
  const { pieces, isLoading } = piecesHooks.usePieces({
    includeHidden: true,
    isTableQuery: true,
    skipProjectFilter: true,
  });
  const { mutate: updateSet } = pieceSetMutations.useUpdatePieceSet({
    meta: { success: undefined },
  });
  const mode = pieceSet.config.pieces.mode;
  const options = modeOptions();

  const changeMode = (value: string) => {
    const nextMode = options.find((option) => option.value === value)?.value;
    if (!nextMode || nextMode === mode || !pieces) return;
    updateSet(
      {
        id: pieceSet.id,
        request: {
          pieces: pieceSetInclusionUtils.flipSelectionMode({
            current: pieceSet.config.pieces,
            mode: nextMode,
            knownPieceNames: pieces.map((piece) => piece.name),
          }),
        },
      },
      {
        onSuccess: () =>
          toast.success(
            t(
              'Current pieces keep their access. Only pieces added later change.',
            ),
          ),
      },
    );
  };

  return (
    <DropdownMenu>
      <SettingsRow
        className={interactiveRowClass}
        title={
          <DropdownMenuTrigger asChild disabled={isLoading}>
            <RowButton
              {...adminControl(AdminControl.PIECE_SETS_NEW_PIECES_TOGGLE)}
              data-testid="piece-set-include-new-pieces"
            >
              {t('Pieces')}
            </RowButton>
          </DropdownMenuTrigger>
        }
        value={options.find((option) => option.value === mode)?.label}
      >
        <ChevronsUpDown className="size-4 text-gray-11" />
      </SettingsRow>
      <DropdownMenuContent align="start" className="max-w-80">
        <DropdownMenuRadioGroup value={mode} onValueChange={changeMode}>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              <div className="flex flex-col gap-0.5">
                <span>{option.label}</span>
                <span className="text-xs text-gray-11">
                  {option.description}
                </span>
              </div>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function modeOptions(): {
  value: PieceSelectionMode;
  label: string;
  description: string;
}[] {
  return [
    {
      value: PieceSelectionMode.INCLUDE_ALL,
      label: t('Allow all, block some'),
      description: t('Pieces added later show up automatically.'),
    },
    {
      value: PieceSelectionMode.EXCLUDE_ALL,
      label: t('Block all, allow some'),
      description: t('Pieces added later stay hidden until you allow them.'),
    },
  ];
}

const interactiveRowClass =
  'relative cursor-pointer hover:bg-gray-3/50 has-focus-visible:bg-gray-3';

function RowButton({ className, ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={cn(
        "min-w-0 text-left focus-visible:outline-none after:absolute after:inset-0 after:content-[''] disabled:cursor-not-allowed",
        className,
      )}
      {...props}
    />
  );
}
