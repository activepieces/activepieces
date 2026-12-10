import { isNil } from '@activepieces/core-utils';
import { Navigate, useSearchParams } from 'react-router-dom';

import { settingsSections } from '@/app/routes/settings/settings-sections';
import { authenticationSession } from '@/lib/authentication-session';

export function LegacySettingsLinkRedirect() {
  const [searchParams] = useSearchParams();
  const requested = searchParams.get(SETTINGS_PARAM);
  const projectId = authenticationSession.getProjectId();
  if (isNil(requested) || isNil(projectId)) {
    return null;
  }
  const section = settingsSections.resolve(requested);
  return (
    <Navigate
      to={`/projects/${projectId}/settings${
        isNil(section) ? '' : `/${section}`
      }`}
      replace
    />
  );
}

const SETTINGS_PARAM = 'settings';
