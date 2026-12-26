import { ErrorCode, isNil } from '@activepieces/core-utils';
import { t } from 'i18next';
import React, { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { authenticationApi } from '@/api/authentication-api';
import { LoadingScreen } from '@/components/custom/loading-screen';
import { internalErrorToast } from '@/components/ui/sonner';
import { signInRefusal } from '@/features/authentication/utils/sign-in-refusal';
import { OAUTH2_BROADCAST_CHANNEL } from '@/features/connections/utils/oauth2-utils';
import { acquisitionUtils } from '@/lib/acquisition-utils';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';
import {
  FROM_QUERY_PARAM,
  LOGIN_QUERY_PARAM,
  PROVIDER_NAME_QUERY_PARAM,
  STATE_QUERY_PARAM,
} from '@/lib/navigation-utils';

const RedirectPage: React.FC = React.memo(() => {
  const location = useLocation();
  const navigate = useNavigate();
  const hasCheckedParams = useRef(false);
  useEffect(() => {
    if (hasCheckedParams.current) {
      return;
    }
    console.log('redirection works, redirecting....');
    hasCheckedParams.current = true;
    const params = new URLSearchParams(location.search);
    const code = params.get('code');
    const rawState = params.get(STATE_QUERY_PARAM);
    const state = tryParseState(rawState);
    if (state && state[LOGIN_QUERY_PARAM] && code) {
      const providerName = state[PROVIDER_NAME_QUERY_PARAM];
      const from = state[FROM_QUERY_PARAM];
      const handleThirdPartyLogin = async () => {
        try {
          const data = await authenticationApi.claimThirdPartyRequest({
            providerName,
            code,
            attribution: acquisitionUtils.getAcquisitionParams(),
          });
          authenticationSession.saveResponse(data, false);
          if (isNil(data.platformId)) {
            navigate('/create-platform');
            return;
          }
          navigate(from);
        } catch (e) {
          const refusal = signInRefusal.fromError({
            error: e,
            attempted: 'GOOGLE',
            email: null,
          });
          if (!isNil(refusal)) {
            navigate('/sign-in', { replace: true, state: { refusal } });
            return;
          }
          const errorCode = api.isError(e)
            ? (e.response?.data as { code: ErrorCode })?.code
            : undefined;
          if (errorCode === ErrorCode.INVITATION_ONLY_SIGN_UP) {
            toast(t('Invitation only sign up'), {
              description: t(
                'Please ask your administrator to add you to the organization.',
              ),
            });
          } else if (errorCode === ErrorCode.INVALID_CREDENTIALS) {
            toast(t('Sign-in failed'));
          } else {
            internalErrorToast();
          }
          console.error(e);

          navigate('/sign-in');
        }
      };
      handleThirdPartyLogin();
    }

    if (window.opener && code) {
      window.opener.postMessage(
        {
          code: code,
        },
        window.location.origin,
      );
    } else if (
      code &&
      rawState &&
      !state?.[LOGIN_QUERY_PARAM] &&
      typeof BroadcastChannel !== 'undefined'
    ) {
      const channel = new BroadcastChannel(OAUTH2_BROADCAST_CHANNEL);
      channel.postMessage({ code, state: rawState });
      channel.close();
      window.close();
    }
    if (!window.opener && !code) {
      navigate('/');
    }
  }, [location.search]);

  return <LoadingScreen />;
});

RedirectPage.displayName = 'RedirectPage';
const tryParseState = (state: string | null) => {
  if (!state) {
    return null;
  }
  try {
    return JSON.parse(state);
  } catch (e) {
    return null;
  }
};
export { RedirectPage };
