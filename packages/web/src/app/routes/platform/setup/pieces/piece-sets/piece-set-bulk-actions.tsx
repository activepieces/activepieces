import { PieceMetadataModelSummary } from '@activepieces/pieces-framework';
import { PieceSet, UpdatePieceSetRequestBody } from '@activepieces/shared';
import { t } from 'i18next';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { pieceSetMutations } from '@/features/piece-sets';
import { AdminControl, adminControl } from '@/lib/admin-control';

import { ConfirmExcludingRequiredActionsDialog } from './confirm-excluding-required-actions';
import { pieceSetInclusionUtils } from './piece-set-inclusion-utils';

export const BulkPieceSetActions = ({
  pieceSet,
  selectedPieces,
  resetSelection,
}: {
  pieceSet: PieceSet;
  selectedPieces: PieceMetadataModelSummary[];
  resetSelection: () => void;
}) => {
  const { mutate: updateSet } = pieceSetMutations.useUpdatePieceSet();
  const [requestToConfirm, setRequestToConfirm] =
    useState<UpdatePieceSetRequestBody | null>(null);

  const save = (request: UpdatePieceSetRequestBody) => {
    updateSet({ id: pieceSet.id, request });
    resetSelection();
  };

  const removeSelected = () => {
    const request: UpdatePieceSetRequestBody = {
      pieces: pieceSetInclusionUtils.setPiecesIncluded({
        pieces: pieceSet.config.pieces,
        pieceNames: selectedPieces.map((piece) => piece.name),
        included: false,
      }),
    };
    if (
      pieceSetInclusionUtils.hasExcludedRequiredActions({ pieceSet, request })
    ) {
      setRequestToConfirm(request);
      return;
    }
    save(request);
  };

  return (
    <>
      <Button
        {...adminControl(AdminControl.PIECE_SETS_EXCLUDE_RUN)}
        variant="outline"
        size="sm"
        className="text-danger-11"
        onClick={removeSelected}
      >
        <Trash2 className="size-4" />
        {t('Remove from set')}
      </Button>
      <ConfirmExcludingRequiredActionsDialog
        excludedRequiredActions={
          requestToConfirm
            ? pieceSetInclusionUtils.findExcludedRequiredActions({
                pieceSet,
                request: requestToConfirm,
              })
            : null
        }
        reason="removePieces"
        onConfirm={() => {
          if (requestToConfirm) {
            save(requestToConfirm);
          }
          setRequestToConfirm(null);
        }}
        onCancel={() => setRequestToConfirm(null)}
      />
    </>
  );
};
