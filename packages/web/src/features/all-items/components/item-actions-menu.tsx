import { t } from 'i18next';
import {
  Copy,
  CornerUpLeft,
  Download,
  MoreHorizontal,
  Pencil,
  Share2,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { useEmbedding } from '@/components/providers/embed-provider';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ShareTemplateDialog } from '@/features/flows';
import { api } from '@/lib/api';

import { AllItemsActions } from '../hooks/use-all-items-actions';
import { AllItemsEntry, allItemsEntries } from '../lib/all-items-entries';

export function ItemActionsMenu({
  entry,
  onRename,
  onMove,
  actions,
  canEdit,
  placement,
}: {
  entry: AllItemsEntry;
  onRename: () => void;
  onMove: () => void;
  actions: AllItemsActions;
  canEdit: boolean;
  placement: MenuPlacement;
}) {
  const name = allItemsEntries.facts(entry).name;
  const { embedState } = useEmbedding();
  const isFlow = entry.kind === 'flow';
  const canExport = !(isFlow && embedState.hideExportAndImportFlow);
  if (!canEdit && !canExport) {
    return null;
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={TRIGGER_SIZE[placement]}
          aria-label={t('Actions')}
          className={TRIGGER_CLASS[placement]}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {canEdit && (
          <DropdownMenuItem onSelect={onRename}>
            <Pencil className="size-4" />
            {t('Rename')}
          </DropdownMenuItem>
        )}
        {canEdit && entry.kind === 'flow' && !embedState.hideDuplicateFlow && (
          <DropdownMenuItem
            onSelect={() => actions.duplicate.mutate(entry.item.flow)}
            disabled={actions.duplicate.isPending}
          >
            <Copy className="size-4" />
            {t('Duplicate')}
          </DropdownMenuItem>
        )}
        {canEdit && !embedState.hideFolders && (
          <DropdownMenuItem onSelect={onMove}>
            <CornerUpLeft className="size-4" />
            {t('Move To')}
          </DropdownMenuItem>
        )}
        {canExport && (
          <DropdownMenuItem onSelect={() => actions.exportEntries([entry])}>
            <Download className="size-4" />
            {t('Export')}
          </DropdownMenuItem>
        )}
        {canEdit && entry.kind === 'flow' && !embedState.isEmbedded && (
          <ShareTemplateDialog
            flowId={entry.item.flow.id}
            flowVersionId={entry.item.flow.version.id}
          >
            <DropdownMenuItem onSelect={(event) => event.preventDefault()}>
              <Share2 className="size-4" />
              {t('Share')}
            </DropdownMenuItem>
          </ShareTemplateDialog>
        )}
        {canEdit && (
          <>
            <DropdownMenuSeparator />
            <ConfirmationDeleteDialog
              title={t('Delete {name}', { name })}
              message={t('Deleting "{name}" cannot be undone.', { name })}
              mutationFn={async () => {
                await actions.remove.mutateAsync([entry]);
              }}
              onError={(error) =>
                toast.error(
                  api.extractServerErrorMessage(
                    error,
                    t('Failed to delete item'),
                  ),
                )
              }
              entityName={entry.kind}
              buttonText={t('Delete')}
            >
              <DropdownMenuItem
                onSelect={(event) => event.preventDefault()}
                className="text-danger-11 focus:text-danger-11"
              >
                <Trash2 className="size-4" />
                {t('Delete')}
              </DropdownMenuItem>
            </ConfirmationDeleteDialog>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const TRIGGER_SIZE = {
  row: 'icon-sm',
  card: 'icon-xs',
} as const;

const TRIGGER_CLASS: Record<MenuPlacement, string> = {
  row: 'opacity-60 group-hover:opacity-100 data-[state=open]:opacity-100',
  card: 'pointer-events-none rounded-full opacity-0 transition-opacity focus-visible:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100 data-[state=open]:pointer-events-auto data-[state=open]:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100',
};

type MenuPlacement = 'row' | 'card';
