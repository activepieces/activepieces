export function memberListProgress<Q extends PagedQueryState>({
  sources,
  admins,
}: {
  sources: { query: Q; enabled: boolean }[];
  admins: AdminsSource;
}) {
  const current = sources.find((source) => !isSourceDone(source))?.query;
  const waitingForAdmins =
    current === undefined && admins.needed && !admins.isSuccess;
  const loadMoreFailed =
    current?.isError === true || (waitingForAdmins && admins.isError);
  return {
    current,
    waitingForAdmins,
    loadMoreFailed,
    hasMore: current !== undefined || waitingForAdmins,
    isFetchingMore:
      current?.isFetching === true || (waitingForAdmins && admins.isFetching),
  };
}

export function isSourceDone({
  query,
  enabled,
}: {
  query: PagedQueryState;
  enabled: boolean;
}) {
  return (
    !enabled ||
    (query.isSuccess && !query.isPlaceholderData && !query.hasNextPage)
  );
}

export function hasAllPages({
  query,
  enabled,
}: {
  query: PagedQueryState;
  enabled: boolean;
}) {
  return !enabled || (query.isSuccess && !query.hasNextPage);
}

type PagedQueryState = {
  isSuccess: boolean;
  isError: boolean;
  isFetching: boolean;
  isPlaceholderData: boolean;
  hasNextPage: boolean;
};

type AdminsSource = {
  needed: boolean;
  isSuccess: boolean;
  isError: boolean;
  isFetching: boolean;
};
