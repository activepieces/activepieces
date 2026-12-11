import { ComponentType, createContext, ReactNode, useContext } from 'react';

export function AssistantPanel() {
  const View = useContext(AssistantPanelViewContext);
  return View ? <View /> : null;
}

export function AssistantPanelViewProvider({
  view,
  children,
}: {
  view: ComponentType;
  children: ReactNode;
}) {
  return (
    <AssistantPanelViewContext.Provider value={view}>
      {children}
    </AssistantPanelViewContext.Provider>
  );
}

const AssistantPanelViewContext = createContext<ComponentType | null>(null);
