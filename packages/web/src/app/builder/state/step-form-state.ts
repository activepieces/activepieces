import { ApFunction } from '@activepieces/core-formula';
import { StoreApi } from 'zustand';

import { BuilderState } from '../builder-hooks';

type InsertMentionHandler = (propertyPath: string) => void;
type FunctionInsertTarget = {
  insertFunction: (fn: ApFunction) => void;
  focus: () => void;
};
export type StepFormState = {
  insertMention: InsertMentionHandler | null;
  setInsertMentionHandler: (handler: InsertMentionHandler | null) => void;
  functionInsertTarget: FunctionInsertTarget | null;
  setFunctionInsertTarget: (target: FunctionInsertTarget | null) => void;
  isFocusInsideListMapperModeInput: boolean;
  setIsFocusInsideListMapperModeInput: (
    isFocusInsideListMapperModeInput: boolean,
  ) => void;
};

export const createStepFormState = (
  set: StoreApi<BuilderState>['setState'],
): StepFormState => {
  return {
    setInsertMentionHandler: (insertMention: InsertMentionHandler | null) => {
      set({ insertMention, functionInsertTarget: null });
    },
    insertMention: null,
    functionInsertTarget: null,
    setFunctionInsertTarget: (
      functionInsertTarget: FunctionInsertTarget | null,
    ) => {
      set({ functionInsertTarget });
    },
    isFocusInsideListMapperModeInput: false,
    setIsFocusInsideListMapperModeInput: (
      isFocusInsideListMapperModeInput: boolean,
    ) => {
      return set(() => ({
        isFocusInsideListMapperModeInput,
      }));
    },
  };
};
