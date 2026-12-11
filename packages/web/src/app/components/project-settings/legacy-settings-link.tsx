import { isNil } from '@activepieces/core-utils';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';

import { settingsSections } from '@/app/routes/settings/settings-sections';

export function LegacySettingsLinkRedirect() {
  const { pathname, search } = useLocation();
  return <SettingsParamRedirect key={`${pathname}${search}`} />;
}

function SettingsParamRedirect() {
  const [searchParams] = useSearchParams();
  const requested = searchParams.get(SETTINGS_PARAM);
  if (isNil(requested)) {
    return null;
  }
  const section = settingsSections.resolve(requested);
  return (
    <Navigate
      to={`/settings/space/${
        isNil(section) ? '' : settingsSections.toPage(section)
      }`}
      replace
    />
  );
}

const SETTINGS_PARAM = 'settings';
