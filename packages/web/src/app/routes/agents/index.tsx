import { Navigate } from 'react-router-dom';

import { authenticationSession } from '@/lib/authentication-session';

const AgentsPage = () => (
  <Navigate
    to={`${authenticationSession.appendProjectRoutePrefix(
      '/flows',
    )}?type=agent`}
    replace
  />
);

export { AgentsPage };
