import { Navigate, useLocation } from 'react-router-dom';

import { AutomaticTrialActivation } from '@/features/billing';
import { projectCollectionUtils } from '@/features/projects';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { isEmbedDocument } from '@/lib/ap-browser-storage';

import { authenticationSession } from '../../lib/authentication-session';

type AllowOnlyLoggedInUserOnlyGuardProps = {
  children: React.ReactNode;
};
export const AllowOnlyLoggedInUserOnlyGuard = ({
  children,
}: AllowOnlyLoggedInUserOnlyGuardProps) => {
  const location = useLocation();
  if (!authenticationSession.isLoggedIn()) {
    authenticationSession.logOut();
    // In the embed, logOut() told the host and kept the token; sign-in would
    // see that token and send the user straight back here, in a loop.
    if (isEmbedDocument()) {
      return null;
    }
    const searchParams = new URLSearchParams();
    searchParams.set('from', location.pathname + location.search);
    return <Navigate to={`/sign-in?${searchParams.toString()}`} replace />;
  }
  if (authenticationSession.isOnboarding()) {
    return <Navigate to="/create-platform" replace />;
  }
  return <LoggedInSession>{children}</LoggedInSession>;
};

function LoggedInSession({ children }: { children: React.ReactNode }) {
  platformHooks.useCurrentPlatform();
  flagsHooks.useFlags();
  projectCollectionUtils.useCurrentProject();
  return (
    <>
      <AutomaticTrialActivation />
      {children}
    </>
  );
}
