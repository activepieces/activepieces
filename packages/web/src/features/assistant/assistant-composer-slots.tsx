import { createContext, ReactNode, useContext } from 'react';

export function AssistantComposerSlotsProvider({
  slots,
  children,
}: {
  slots: AssistantComposerSlots;
  children: ReactNode;
}) {
  return (
    <SlotsContext.Provider value={slots}>{children}</SlotsContext.Provider>
  );
}

export function useAssistantComposerSlots(): AssistantComposerSlots | null {
  return useContext(SlotsContext);
}

const SlotsContext = createContext<AssistantComposerSlots | null>(null);

export type AssistantComposerSlots = {
  chip: ReactNode;
  toolbar: (composer: ComposerAccess) => ReactNode;
  toolbarEnd: ReactNode;
  transformOutgoing: (text: string) => string;
};

export type ComposerAccess = {
  value: string;
  fill: (text: string) => void;
};
