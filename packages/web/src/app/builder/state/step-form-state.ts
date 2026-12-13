import { ApFunction } from '@activepieces/core-formula';
import { StoreApi } from 'zustand';

import { BuilderState } from '../builder-hooks';

export const createStepFormState = (
  set: StoreApi<BuilderState>['setState'],
): StepFormState => {
  return {
    setInsertMentionHandler: (insertMention: InsertMentionHandler | null) => {
      set({ insertMention });
    },
    insertMention: null,
    functionInsertTarget: null,
    setFunctionInsertTarget: (
      functionInsertTarget: FunctionInsertTarget | null,
    ) => {
      set({ functionInsertTarget });
    },
    releaseFunctionInsertTarget: (target: FunctionInsertTarget) => {
      set((state) =>
        state.functionInsertTarget === target
          ? { functionInsertTarget: null }
          : {},
      );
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

type InsertMentionHandler = (propertyPath: string) => void;

export type FunctionInsertTarget = {
  insertFunction: (fn: ApFunction) => void;
  focus: () => void;
};

export type StepFormState = {
  insertMention: InsertMentionHandler | null;
  setInsertMentionHandler: (handler: InsertMentionHandler | null) => void;
  functionInsertTarget: FunctionInsertTarget | null;
  setFunctionInsertTarget: (target: FunctionInsertTarget | null) => void;
  releaseFunctionInsertTarget: (target: FunctionInsertTarget) => void;
  isFocusInsideListMapperModeInput: boolean;
  setIsFocusInsideListMapperModeInput: (
    isFocusInsideListMapperModeInput: boolean,
  ) => void;
};
