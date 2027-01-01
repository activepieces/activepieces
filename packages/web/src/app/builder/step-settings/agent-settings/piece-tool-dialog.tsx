import { isNil } from '@activepieces/core-utils';
import {
  AgentTool,
  mcpToolNameUtils,
  PieceAudienceFilter,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronLeft } from 'lucide-react';
import { useMemo, useEffect, useContext } from 'react';
import { toast } from 'sonner';
import { useDebounce } from 'use-debounce';

import { LogoPlate } from '@/components/custom/logo-plate';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from '@/components/ui/dialog';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  PieceActionsList,
  PiecesList,
  usePieceToolsDialogStore,
} from '@/features/agents';
import {
  stepsHooks,
  PieceStepMetadataWithSuggestions,
} from '@/features/pieces';

import {
  DynamicPropertiesContext,
  DynamicPropertiesProvider,
} from '../../piece-properties/dynamic-properties-context';

import { PredefinedInputsForm } from './predefined-inputs-form';

type AgentToolsDialogProps = {
  tools: AgentTool[];
  onToolsUpdate: (tools: AgentTool[]) => void;
};

const excludedPieces = [
  '@activepieces/piece-ai',
  '@activepieces/piece-mcp',
  '@activepieces/piece-openai',
  '@activepieces/piece-claude',
  '@activepieces/piece-google-gemini',
  '@activepieces/piece-grok-xai',
];

export function AgentPieceDialog({
  tools,
  onToolsUpdate,
}: AgentToolsDialogProps) {
  const {
    showAddPieceDialog,
    selectedPage,
    searchQuery,
    selectedAction,
    isPieceAuthSet,
    selectedPiece,
    editingPieceTool,
    createNewPieceTool,
    goBackToActionsList,
    handlePieceSelect,
    handleActionSelect,
    goBackToPiecesList,
    closePieceDialog,
  } = usePieceToolsDialogStore();

  const [debouncedQuery] = useDebounce(searchQuery, 300);

  const { metadata, isLoading: isPiecesLoading } =
    stepsHooks.useAllStepsMetadata({
      searchQuery: debouncedQuery,
      type: 'action',
      audience: PieceAudienceFilter.AI,
    });

  const { metadata: allMetadata } = stepsHooks.useAllStepsMetadata({
    searchQuery: '',
    type: 'action',
    audience: PieceAudienceFilter.ALL,
    enabled: !isNil(editingPieceTool),
  });

  const pieceMetadata = useMemo(() => {
    return (
      metadata
        ?.filter(
          (m): m is PieceStepMetadataWithSuggestions =>
            'suggestedActions' in m && 'suggestedTriggers' in m,
        )
        .filter((piece) => !excludedPieces.includes(piece.pieceName)) ?? []
    );
  }, [metadata]);

  useEffect(() => {
    if (!showAddPieceDialog) return;
    if (!isNil(editingPieceTool) && !isNil(allMetadata)) {
      const piece = allMetadata.find(
        (p): p is PieceStepMetadataWithSuggestions =>
          'suggestedActions' in p &&
          'suggestedTriggers' in p &&
          p.pieceName === editingPieceTool.pieceMetadata.pieceName,
      );

      if (piece) {
        handlePieceSelect(piece);
        const action = piece.suggestedActions?.find((a) => {
          return (
            mcpToolNameUtils.createPieceToolName(piece.pieceName, a.name) ===
            editingPieceTool.toolName
          );
        });
        if (action) {
          handleActionSelect(action);
        }
      }
    }
  }, [showAddPieceDialog, editingPieceTool, allMetadata]);

  const authIsSetValue = isPieceAuthSet();

  const handleSave = () => {
    const newTool = createNewPieceTool();
    if (isNil(newTool)) return;

    if (!isNil(editingPieceTool)) {
      const updatedTools = tools.map((tool) =>
        tool.toolName === editingPieceTool.toolName ? newTool : tool,
      );
      onToolsUpdate(updatedTools);
      toast('Piece tool updated');
    } else {
      onToolsUpdate([...tools, newTool]);
      toast('Piece tool added');
    }

    closePieceDialog();
  };

  const handleDialogClose = (open: boolean) => {
    if (!open) {
      closePieceDialog();
    }
  };

  const renderDialogMainContent = () => {
    switch (selectedPage) {
      case 'pieces-list': {
        return (
          <PiecesList
            isPiecesLoading={isPiecesLoading}
            pieceMetadata={pieceMetadata}
          />
        );
      }
      case 'actions-list': {
        return <PieceActionsList tools={tools} />;
      }
      case 'action-inputs': {
        return <PredefinedInputsForm />;
      }
    }
  };

  const renderDialogHeaderContent = () => {
    switch (selectedPage) {
      case 'pieces-list': {
        return t('Connect apps with the agent');
      }
      case 'actions-list': {
        return (
          selectedPiece && (
            <div className="flex items-center justify-start gap-2">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={goBackToPiecesList}
                  >
                    <ChevronLeft className="size-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t('Back')}</TooltipContent>
              </Tooltip>
              {t(selectedPiece.displayName)}
            </div>
          )
        );
      }
      case 'action-inputs': {
        return (
          selectedAction && (
            <div className="flex items-center justify-start gap-2">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={goBackToActionsList}
                  >
                    <ChevronLeft className="size-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t('Back')}</TooltipContent>
              </Tooltip>
              <LogoPlate
                className="size-9 rounded-md p-1.5"
                border
                src={selectedPiece?.logoUrl}
                alt=""
              />
              <div className="min-w-0 flex flex-col">
                <span>{selectedAction.displayName}</span>
                {selectedAction.description && (
                  <span className="text-xs font-normal text-gray-11 line-clamp-1">
                    {selectedAction.description}
                  </span>
                )}
              </div>
            </div>
          )
        );
      }
    }
  };

  return (
    <Dialog open={showAddPieceDialog} onOpenChange={handleDialogClose}>
      <DialogContent className="w-[90vw] max-w-[750px] h-[80vh] max-h-[800px] flex flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="min-h-16 flex px-4 items-start justify-center mb-0 border-b">
          <DialogTitle>{renderDialogHeaderContent()}</DialogTitle>
        </DialogHeader>

        <DynamicPropertiesProvider key={selectedPage}>
          {renderDialogMainContent()}

          {selectedPage === 'action-inputs' && (
            <DialogFooter className="border-t p-4 mt-auto">
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  {t('Close')}
                </Button>
              </DialogClose>
              <SaveToolButton
                disabled={!authIsSetValue}
                isEditing={!isNil(editingPieceTool)}
                onSave={handleSave}
              />
            </DialogFooter>
          )}
        </DynamicPropertiesProvider>
      </DialogContent>
    </Dialog>
  );
}

function SaveToolButton({ disabled, isEditing, onSave }: SaveToolButtonProps) {
  const { isLoadingDynamicProperties } = useContext(DynamicPropertiesContext);
  return (
    <Button
      loading={false}
      disabled={disabled || isLoadingDynamicProperties}
      type="button"
      onClick={onSave}
    >
      {isEditing ? t('Update Tool') : t('Add Tool')}
    </Button>
  );
}

type SaveToolButtonProps = {
  disabled: boolean;
  isEditing: boolean;
  onSave: () => void;
};
