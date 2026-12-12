import { PieceSelectorTabConfig } from '@activepieces/shared';
import { Dispatch, SetStateAction } from 'react';

export type PieceSelectorEdit = {
  setTabs: Dispatch<SetStateAction<PieceSelectorTabConfig[]>>;
  setPinnedPieces: Dispatch<SetStateAction<string[]>>;
};
