import { isNil } from '@activepieces/core-utils';
import { ActionBase } from '@activepieces/pieces-framework';
import {
  AgentPieceTool,
  AgentToolType,
  PredefinedInputsStructure,
  mcpToolNameUtils,
} from '@activepieces/shared';
import { create } from 'zustand';

import { PieceStepMetadataWithSuggestions } from '@/features/pieces/types';

import { agentToolAccount } from '../lib/agent-tool-account';

type SelectedDialogPage = 'pieces-list' | 'actions-list' | 'action-inputs';

interface PiecesToolDialogsState {
  showAddPieceDialog: boolean;
  selectedPage: SelectedDialogPage;
  searchQuery: string;
  selectedPiece?: PieceStepMetadataWithSuggestions;
  selectedAction?: ActionBase;
  predefinedInputs?: PredefinedInputsStructure;
  editingPieceTool?: AgentPieceTool;

  setSelectedPage: (page: SelectedDialogPage) => void;
  setSearchQuery: (query: string) => void;
  setPredefinedInputs: (inputs: PredefinedInputsStructure) => void;

  openAddPieceToolDialog: ({
    page,
    tool,
    piece,
  }: {
    page?: SelectedDialogPage;
    tool?: AgentPieceTool;
    piece?: PieceStepMetadataWithSuggestions;
  }) => void;

  handlePieceSelect: (piece: PieceStepMetadataWithSuggestions) => void;
  handleActionSelect: (action: ActionBase) => void;
  goBackToPiecesList: () => void;
  goBackToActionsList: () => void;

  isPieceAuthSet: () => boolean;

  createNewPieceTool: () => AgentPieceTool | null;
  closePieceDialog: () => void;
  resetDialogState: () => void;
}

function pruneRemovedFields({
  predefinedInputs,
  actionProps,
}: {
  predefinedInputs?: PredefinedInputsStructure;
  actionProps: object;
}): PredefinedInputsStructure | undefined {
  if (isNil(predefinedInputs)) {
    return undefined;
  }
  return {
    ...predefinedInputs,
    fields: Object.fromEntries(
      Object.entries(predefinedInputs.fields).filter(([key]) =>
        Object.hasOwn(actionProps, key),
      ),
    ),
  };
}

const initialState = {
  showAddPieceDialog: false,
  selectedPage: 'pieces-list' as SelectedDialogPage,
  searchQuery: '',
  selectedPiece: undefined,
  selectedAction: undefined,
  predefinedInputs: undefined,
  editingPieceTool: undefined,
};

export const usePieceToolsDialogStore = create<PiecesToolDialogsState>(
  (set, get) => ({
    ...initialState,

    setSelectedPage: (page) => set({ selectedPage: page }),
    setSearchQuery: (query) => set({ searchQuery: query }),
    setPredefinedInputs: (inputs) => set({ predefinedInputs: inputs }),
    openAddPieceToolDialog: ({ page = 'pieces-list', tool, piece }) => {
      set({
        showAddPieceDialog: true,
        selectedPage: page,
        editingPieceTool: tool,
        predefinedInputs: tool?.pieceMetadata.predefinedInput,
        selectedPiece: piece,
      });
    },
    handlePieceSelect: (piece) => {
      set({
        selectedPiece: piece,
        selectedPage: 'actions-list',
      });
    },
    handleActionSelect: (action) => {
      set({
        selectedAction: action,
        selectedPage: 'action-inputs',
      });
    },
    goBackToPiecesList: () => {
      set({
        selectedPage: 'pieces-list',
      });
      get().resetDialogState();
    },
    goBackToActionsList: () => {
      set({
        selectedPage: 'actions-list',
        selectedAction: undefined,
        predefinedInputs: undefined,
      });
    },
    isPieceAuthSet: () => {
      const { selectedPiece, selectedAction, predefinedInputs } = get();

      if (isNil(selectedPiece) || isNil(selectedAction)) {
        return false;
      }

      if (
        !agentToolAccount.requiresAccount({
          pieceHasAuth: !isNil(selectedPiece.auth),
          actionRequireAuth: selectedAction.requireAuth,
        })
      ) {
        return true;
      }

      if (!isNil(predefinedInputs?.auth)) {
        return true;
      }

      return false;
    },
    createNewPieceTool: () => {
      const {
        selectedAction,
        selectedPiece,
        predefinedInputs,
        isPieceAuthSet,
      } = get();

      if (!selectedAction || !selectedPiece || !isPieceAuthSet()) {
        return null;
      }

      return {
        type: AgentToolType.PIECE,
        toolName: mcpToolNameUtils.createPieceToolName(
          selectedPiece.pieceName,
          selectedAction.name,
        ),
        pieceMetadata: {
          pieceVersion: selectedPiece.pieceVersion,
          pieceName: selectedPiece.pieceName,
          actionName: selectedAction.name,
          predefinedInput: pruneRemovedFields({
            predefinedInputs,
            actionProps: selectedAction.props,
          }),
        },
      };
    },
    resetDialogState: () => {
      set({
        searchQuery: '',
        selectedPiece: undefined,
        selectedAction: undefined,
        predefinedInputs: undefined,
        editingPieceTool: undefined,
        selectedPage: 'pieces-list',
      });
    },
    closePieceDialog: () => {
      set({ showAddPieceDialog: false });
      get().resetDialogState();
    },
  }),
);

export const piecesToolsUtils = { pruneRemovedFields };
