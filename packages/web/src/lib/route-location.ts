import { matchRoutes, RouteObject } from 'react-router-dom';

const tracked: {
  pathname: string | null;
  search: string | null;
  routes: RouteObject[];
} = {
  pathname: null,
  search: null,
  routes: [],
};

function track(router: TrackableRouter): void {
  tracked.routes = router.routes;
  router.subscribe((state) => {
    tracked.pathname = state.location.pathname;
    tracked.search = state.location.search;
  });
}

function pathname(): string {
  return tracked.pathname ?? window.location.pathname;
}

function search(): string {
  return tracked.search ?? window.location.search;
}

function handleOf(path: string): unknown {
  const matches = matchRoutes(tracked.routes, path);
  return matches?.at(-1)?.route.handle;
}

export const routeLocation = { track, pathname, search, handleOf };

type TrackableRouter = {
  routes: RouteObject[];
  subscribe: (
    listener: (state: {
      location: { pathname: string; search: string };
    }) => void,
  ) => () => void;
};
