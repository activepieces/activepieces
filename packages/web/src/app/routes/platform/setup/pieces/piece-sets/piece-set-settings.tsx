import {
  isPieceVisible,
  PieceSelectionMode,
  PieceSet,
  ProjectWithLimits,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronRight } from 'lucide-react';
import { ReactNode, useState } from 'react';
import { toast } from 'sonner';

import {
  AdminSection,
  SettingsPanel,
  SettingsRow,
  SettingsRowButton,
} from '@/app/components/admin';
import { CopyButton } from '@/components/custom/clipboard/copy-button';
import EditableText from '@/components/custom/editable-text';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { pieceSetMutations, pieceSetUtils } from '@/features/piece-sets';
import { piecesHooks } from '@/features/pieces';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';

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
          title={
            <SettingsRowButton
              {...adminControl(AdminControl.PIECE_SETS_PROJECTS_OPEN)}
              data-testid="piece-set-projects-button"
              onClick={() => setProjectsOpen(true)}
            >
              {t('Projects')}
            </SettingsRowButton>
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
          title={
            <SettingsRowButton
              data-testid="piece-set-required-actions-button"
              onClick={() => setRequiredActionsOpen(true)}
            >
              {t('Required actions')}
            </SettingsRowButton>
          }
          value={requiredActionsSummary}
        >
          <ChevronRight className="size-4 text-gray-11" />
        </SettingsRow>
        {platform.plan.embeddingEnabled && <EmbedKeyRow pieceSet={pieceSet} />}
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

function EmbedKeyRow({ pieceSet }: { pieceSet: PieceSet }) {
  const [isEditing, setIsEditing] = useState(false);
  const {
    mutate: updateSet,
    isPending,
    variables,
  } = pieceSetMutations.useUpdatePieceSet();
  const key = isPending ? variables.request.key ?? pieceSet.key : pieceSet.key;

  return (
    <SettingsRow
      title={t('Embed key')}
      value={
        key ? (
          <div data-testid="piece-set-embed-key">
            <EditableText
              className="font-mono hover:cursor-text"
              value={key}
              readonly={false}
              isEditing={isEditing}
              setIsEditing={setIsEditing}
              ariaLabel={t('Embed key')}
              onValueChange={(value) =>
                updateSet({ id: pieceSet.id, request: { key: value } })
              }
            />
          </div>
        ) : (
          t('None')
        )
      }
    >
      {key && (
        <CopyButton
          value={key}
          variant="ghost"
          size="icon-sm"
          aria-label={t('Copy embed key')}
        />
      )}
    </SettingsRow>
  );
}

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
  const allowedCount = (pieces ?? []).filter((piece) =>
    isPieceVisible({ pieces: pieceSet.config.pieces, name: piece.name }),
  ).length;
  const blockedCount = (pieces?.length ?? 0) - allowedCount;

  const setMode = (newMode: PieceSelectionMode) => {
    if (!pieces) return;
    updateSet(
      {
        id: pieceSet.id,
        request: {
          pieces: pieceSetInclusionUtils.flipSelectionMode({
            current: pieceSet.config.pieces,
            mode: newMode,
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

  const options = [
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

  return (
    <SettingsRow
      title={t('Pieces')}
      value={
        isLoading ? (
          <Skeleton className="h-4 w-40" />
        ) : (
          <PiecesModeSummary
            mode={mode}
            allowedCount={allowedCount}
            blockedCount={blockedCount}
          />
        )
      }
    >
      <Select
        value={mode}
        onValueChange={(value) =>
          setMode(
            value === PieceSelectionMode.INCLUDE_ALL
              ? PieceSelectionMode.INCLUDE_ALL
              : PieceSelectionMode.EXCLUDE_ALL,
          )
        }
        disabled={isLoading}
      >
        <SelectTrigger
          {...adminControl(AdminControl.PIECE_SETS_NEW_PIECES_TOGGLE)}
          data-testid="piece-set-include-new-pieces"
          aria-label={t('Pieces')}
          className="w-auto"
        >
          <SelectValue>
            {options.find((option) => option.value === mode)?.label}
          </SelectValue>
        </SelectTrigger>
        <SelectContent align="end" className="max-w-80">
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              <div className="flex flex-col gap-0.5">
                <span>{option.label}</span>
                <span className="text-xs text-gray-11">
                  {option.description}
                </span>
              </div>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SettingsRow>
  );
}

function PiecesModeSummary({
  mode,
  allowedCount,
  blockedCount,
}: {
  mode: PieceSelectionMode;
  allowedCount: number;
  blockedCount: number;
}) {
  if (mode === PieceSelectionMode.INCLUDE_ALL) {
    return blockedCount === 0
      ? t('All pieces')
      : t('All pieces except {count} blocked', { count: blockedCount });
  }
  if (allowedCount === 0) {
    return (
      <span className="flex flex-col">
        <span>{t('No pieces allowed')}</span>
        <span className="text-xs text-gray-11">
          {t('Builders in these projects see no pieces.')}
        </span>
      </span>
    );
  }
  return t(
    '{count, plural, =1 {Only 1 allowed piece} other {Only # allowed pieces}}',
    { count: allowedCount },
  );
}
