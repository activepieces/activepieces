import { t } from 'i18next';
import { useEffect } from 'react';
import { create } from 'zustand';

import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAssistantPanel } from '@/features/assistant/assistant-panel-store';
import { useAssistantAvailable } from '@/features/assistant/use-assistant-available';
import { windowSizeHooks } from '@/features/workspace/lib/window-size-hooks';

export function useSharedRightColumn(stepPanelOpen: boolean): SharedColumn {
  const available = useAssistantAvailable();
  const assistantOpen = useAssistantPanel((s) => s.open);
  const wide = windowSizeHooks.useViewportWidth() >= SHARED_BELOW_PX;
  const phone = windowSizeHooks.useIsPhone();
  const tab = useRightColumn((s) => s.tab);
  const shared = available && assistantOpen && stepPanelOpen && !wide && !phone;

  useEffect(() => {
    useRightColumn.setState({ stepPanelOpen });
    if (stepPanelOpen) useRightColumn.setState({ tab: 'step' });
    return () => useRightColumn.setState({ stepPanelOpen: false });
  }, [stepPanelOpen]);

  return { shared, tab };
}

export function useAssistantInSharedColumn(): boolean {
  const stepPanelOpen = useRightColumn((s) => s.stepPanelOpen);
  const wide = windowSizeHooks.useViewportWidth() >= SHARED_BELOW_PX;
  return stepPanelOpen && !wide;
}

export function RightColumnTabs({ label }: { label: string }) {
  const tab = useRightColumn((s) => s.tab);
  return (
    <Tabs
      value={tab}
      onValueChange={(value) =>
        useRightColumn.setState({
          tab: value === 'assistant' ? 'assistant' : 'step',
        })
      }
      className="shrink-0 border-b border-gray-6 px-3 py-2"
    >
      <TabsList>
        <TabsTrigger value="step">{label}</TabsTrigger>
        <TabsTrigger value="assistant">{t('Assistant')}</TabsTrigger>
      </TabsList>
    </Tabs>
  );
}

const SHARED_BELOW_PX = 1440;

const useRightColumn = create<RightColumnState>(() => ({
  stepPanelOpen: false,
  tab: 'step',
}));

useAssistantPanel.subscribe((state, previous) => {
  if (state.open && !previous.open) {
    useRightColumn.setState({ tab: 'assistant' });
  }
});

type RightColumnTab = 'step' | 'assistant';

type RightColumnState = {
  stepPanelOpen: boolean;
  tab: RightColumnTab;
};

type SharedColumn = { shared: boolean; tab: RightColumnTab };
