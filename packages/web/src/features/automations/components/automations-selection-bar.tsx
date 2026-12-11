import { t } from 'i18next';
import { Download, FolderInput, Sparkles, Trash2, X } from 'lucide-react';

import { PermissionNeededTooltip } from '@/components/custom/permission-needed-tooltip';
import { useEmbedding } from '@/components/providers/embed-provider';
import { Button } from '@/components/ui/button';

import { AutomationsPageKind } from '../lib/types';

export const AutomationsSelectionBar = ({
  kind,
  selectedCount,
  canExport,
  exportsFlowsOnly,
  onAskAssistant,
  canWrite,
  canMove,
  isMoving,
  isExporting,
  onMoveClick,
  onDeleteClick,
  onExportClick,
  onClearSelection,
}: {
  kind: AutomationsPageKind;
  selectedCount: number;
  canExport: boolean;
  exportsFlowsOnly: boolean;
  onAskAssistant?: () => void;
  canWrite: boolean;
  canMove: boolean;
  isMoving: boolean;
  isExporting: boolean;
  onMoveClick: () => void;
  onDeleteClick: () => void;
  onExportClick: () => void;
  onClearSelection: () => void;
}) => {
  const { embedState } = useEmbedding();
  const showExport =
    canExport && (kind === 'table' || !embedState.hideExportAndImportFlow);

  return (
    <div
      className="flex min-h-12 flex-wrap items-center gap-2 py-2"
      data-testid="automations-selection-bar"
      role="toolbar"
      aria-label={t('Bulk actions')}
    >
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t('Clear selection')}
        onClick={onClearSelection}
      >
        <X />
      </Button>
      <span className="pr-2 text-sm font-medium text-gray-12 tabular-nums">
        {t('{count} selected', { count: selectedCount })}
      </span>
      {onAskAssistant && (
        <Button variant="outline" size="sm" onClick={onAskAssistant}>
          <Sparkles />
          {t('Ask Assistant')}
        </Button>
      )}
      {!embedState.hideFolders && (
        <PermissionNeededTooltip hasPermission={canMove}>
          <Button
            variant="outline"
            size="sm"
            onClick={onMoveClick}
            disabled={!canMove || isMoving}
          >
            <FolderInput />
            {t('Move to folder')}
          </Button>
        </PermissionNeededTooltip>
      )}
      {showExport && (
        <Button
          variant="outline"
          size="sm"
          onClick={onExportClick}
          loading={isExporting}
        >
          <Download />
          {exportsFlowsOnly ? t('Export flows') : t('Export')}
        </Button>
      )}
      <PermissionNeededTooltip hasPermission={canWrite}>
        <Button
          variant="outline"
          size="sm"
          className="text-danger-11"
          onClick={onDeleteClick}
          disabled={!canWrite}
        >
          <Trash2 />
          {t('Delete')}
        </Button>
      </PermissionNeededTooltip>
    </div>
  );
};
