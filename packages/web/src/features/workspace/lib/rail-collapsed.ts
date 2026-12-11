import { useCallback } from 'react';
import { matchPath, useLocation } from 'react-router-dom';
import { create } from 'zustand';

import { routesThatRequireProjectId } from '@/lib/route-utils';
import { safeStorage } from '@/lib/safe-storage';

import { layoutMove } from './layout-move';

export function useRailOpen(): boolean {
  const { pathname } = useLocation();
  return useRail((state) => railIsOpen({ state, pathname }));
}

export function useRailOpenState() {
  const open = useRailOpen();
  const { pathname } = useLocation();

  const onOpenChange = useCallback(
    (next: boolean) => {
      layoutMove.run({
        waitForRoute: false,
        update: () => update({ preference: !next, openedOn: pathname }),
      });
    },
    [pathname],
  );

  return { open, onOpenChange };
}

function railIsOpen({
  state,
  pathname,
}: {
  state: RailState;
  pathname: string;
}): boolean {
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
}));

export const railUtils = { railIsOpen, store: useRail };

type RailState = {
  preference: boolean;
  openedOn: string | null;
};
