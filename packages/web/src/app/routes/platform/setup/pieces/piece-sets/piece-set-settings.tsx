import { PieceSelectionMode, PieceSet } from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronRight } from 'lucide-react';
import { ComponentProps, useState } from 'react';

import {
  AdminSection,
  SettingsPanel,
  SettingsRow,
} from '@/app/components/admin';
import { CopyButton } from '@/components/custom/clipboard/copy-button';
import EditableText from '@/components/custom/editable-text';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { pieceSetMutations } from '@/features/piece-sets';
import { piecesHooks } from '@/features/pieces';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { cn } from '@/lib/utils';

import { pieceSetInclusionUtils } from './piece-set-inclusion-utils';
import {
  PieceSetProjectsSheet,
  summarizeProjects,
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
  const { projects, isLoading: projectsLoading } =
    usePieceSetAssignedProjects(pieceSet);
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
          value={
            projectsLoading ? (
              <Skeleton className="h-4 w-40" />
            ) : (
              summarizeProjects(projects)
            )
          }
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

function PiecesModeRow({ pieceSet }: { pieceSet: PieceSet }) {
  const { pieces, isLoading } = piecesHooks.usePieces({
    includeHidden: true,
    isTableQuery: true,
    skipProjectFilter: true,
  });
  const { mutate: updateSet } = pieceSetMutations.useUpdatePieceSet();
  const includeNewPieces =
    pieceSet.config.pieces.mode === PieceSelectionMode.INCLUDE_ALL;

  const toggleNewPieces = (include: boolean) => {
    if (!pieces) return;
    updateSet({
      id: pieceSet.id,
      request: {
        pieces: pieceSetInclusionUtils.flipSelectionMode({
          current: pieceSet.config.pieces,
          mode: include
            ? PieceSelectionMode.INCLUDE_ALL
            : PieceSelectionMode.EXCLUDE_ALL,
          knownPieceNames: pieces.map((piece) => piece.name),
        }),
      },
    });
  };

  return (
    <SettingsRow
      title={t('Pieces')}
      value={
        includeNewPieces
          ? t('New pieces are allowed')
          : t('New pieces are blocked')
      }
    >
      <Switch
        {...adminControl(AdminControl.PIECE_SETS_NEW_PIECES_TOGGLE)}
        data-testid="piece-set-include-new-pieces"
        aria-label={t('Include new pieces')}
        checked={includeNewPieces}
        disabled={isLoading}
        onCheckedChange={toggleNewPieces}
      />
    </SettingsRow>
  );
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
