import { useEffect, useRef } from 'react';

import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsTrigger, TabsList } from '@/components/ui/tabs';

import {
  PieceSelectorTabType,
  usePieceSelectorTabs,
} from '../stores/piece-selector-tabs-provider';
import { ResolvedPieceSelectorTab } from '../utils/piece-selector-customization';

export const PieceSelectorTabs = ({
  tabs,
}: {
  tabs: ResolvedPieceSelectorTab[];
}) => {
  const { selectedTab, selectedCustomTabId, setSelectedTab } =
    usePieceSelectorTabs();
  const viewportRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    const onWheel = (event: WheelEvent) => {
      const canScroll = viewport.scrollWidth > viewport.clientWidth;
      if (!canScroll || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) {
        return;
      }
      viewport.scrollLeft += event.deltaY;
      event.preventDefault();
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, []);
  const selectedTabKey =
    selectedTab === PieceSelectorTabType.CUSTOM
      ? selectedCustomTabId ?? ''
      : selectedTab;
  return (
    <Tabs
      value={selectedTabKey}
      onValueChange={(value) => {
        const tab = tabs.find((candidate) => candidate.key === value);
        if (tab) {
          setSelectedTab(tab.type, tab.customTabId ?? null);
        }
      }}
      className="w-full min-w-0"
    >
      <ScrollArea
        orientation="horizontal"
        viewPortRef={viewportRef}
        className="-mb-2 pb-2"
      >
        <TabsList
          variant="outline"
          className="flex h-8 w-max min-w-full justify-start gap-1 px-3"
        >
          {tabs.map((tab) => (
            <TabsTrigger
              key={tab.key}
              value={tab.key}
              data-testid={`piece-selector-tab-${tab.key}`}
              className="h-8 shrink-0 gap-1.5 rounded-lg px-2.5 font-normal text-gray-11 transition-colors duration-(--dur-micro) ease-(--ease-ap-out) hover:bg-gray-4 data-[state=active]:bg-gray-3 data-[state=active]:font-medium data-[state=active]:text-gray-12 data-[state=active]:shadow-none [&>svg]:size-4 [&>svg]:shrink-0"
            >
              {tab.icon}
              <span className="max-w-40 truncate">{tab.name}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </ScrollArea>
    </Tabs>
  );
};
