import { PieceSelectorTabConfig } from '@activepieces/shared';
import { Dispatch, SetStateAction } from 'react';

export const PIECE_SELECTOR_NAME_MAX_LENGTH = 40;

export type PieceSelectorEdit = {
  setTabs: Dispatch<SetStateAction<PieceSelectorTabConfig[]>>;
  setPinnedPieces: Dispatch<SetStateAction<string[]>>;
};
