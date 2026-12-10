import { Navigate, useLocation } from 'react-router-dom';

export function RedirectKeepingLocation({
  to,
  dropParams = [],
}: {
  to: string;
  dropParams?: string[];
}) {
  const { search, hash, state } = useLocation();
  const [path, targetQuery = ''] = to.split('?');
  const params = new URLSearchParams(search);
  dropParams.forEach((key) => params.delete(key));
  new URLSearchParams(targetQuery).forEach((value, key) =>
    params.set(key, value),
  );
  const query = params.toString();
  return (
    <Navigate
      to={`${path}${query === '' ? '' : `?${query}`}${hash}`}
      state={state}
      replace
    />
  );
}
