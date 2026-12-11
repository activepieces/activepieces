import { useCallback } from 'react';
import { matchPath, useLocation } from 'react-router-dom';
import { create } from 'zustand';

import { useAssistantPanel } from '@/features/assistant/assistant-panel-store';
import { useAssistantAvailable } from '@/features/assistant/use-assistant-available';
import { MOBILE_BREAKPOINT } from '@/hooks/use-mobile';
import { routesThatRequireProjectId } from '@/lib/route-utils';
import { safeStorage } from '@/lib/safe-storage';

import { layoutMove } from './layout-move';
import { windowSizeHooks } from './window-size-hooks';

export function useRailOpen(): boolean {
  const { pathname } = useLocation();
  const crowded = useAssistantCrowdsRail();
  return useRail((state) => railIsOpen({ state, pathname, crowded }));
}

export function useRailOpenState() {
  const open = useRailOpen();
  const crowded = useAssistantCrowdsRail();
  const { pathname } = useLocation();

  const onOpenChange = useCallback(
    (next: boolean) => {
      layoutMove.run({
        waitForRoute: false,
        update: () =>
          crowded
            ? useRail.setState({ crowdedOverride: next })
            : update({ preference: !next, openedOn: pathname }),
      });
    },
    [pathname, crowded],
  );

  return { open, onOpenChange };
}

function useAssistantCrowdsRail(): boolean {
  const available = useAssistantAvailable();
  const assistantOpen = useAssistantPanel((s) => s.open);
  const width = windowSizeHooks.useViewportWidth();
  return (
    available &&
    assistantOpen &&
    width < CROWDED_BELOW &&
    width >= MOBILE_BREAKPOINT
  );
}

function railIsOpen({
  state,
  pathname,
  crowded = false,
}: {
  state: RailState;
  pathname: string;
  crowded?: boolean;
}): boolean {
  if (crowded) {
    return state.crowdedOverride ?? false;
  }
  const routeHoldsItClosed =
    state.openedOn !== pathname &&
    ROUTES_THAT_HOLD_THE_RAIL_CLOSED.some(
      (route) => matchPath(route, pathname) !== null,
    );
  return !(state.preference || routeHoldsItClosed);
}

function update(patch: Partial<RailState>) {
  useRail.setState(patch);
  safeStorage.write({
    area: 'local',
    key: PREFERENCE_KEY,
    value: String(useRail.getState().preference),
  });
}

const PREFERENCE_KEY = 'primary-rail-collapsed';
const CROWDED_BELOW = 1600;

const AGENT_ROUTES = [
  routesThatRequireProjectId.singleAgent,
  routesThatRequireProjectId.singleAgentRuns,
];

const ROUTES_THAT_HOLD_THE_RAIL_CLOSED = AGENT_ROUTES.flatMap((route) => [
  route,
  `/projects/:projectId${route}`,
]);

const useRail = create<RailState>(() => ({
  preference:
    safeStorage.read({ area: 'local', key: PREFERENCE_KEY }) === 'true',
  openedOn: null,
  crowdedOverride: null,
}));

useAssistantPanel.subscribe((panel, previous) => {
  if (panel.open !== previous.open) {
    useRail.setState({ crowdedOverride: null });
  }
});

export const railUtils = { railIsOpen, store: useRail };

type RailState = {
  preference: boolean;
  openedOn: string | null;
  crowdedOverride: boolean | null;
};
