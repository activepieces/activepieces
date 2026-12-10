import {
  ApEdition,
  ApFlagId,
  ThirdPartyAuthnProviderEnum,
  ThirdPartyAuthnProvidersToShowMap,
  TelemetryEventName,
} from '@activepieces/shared';
import { t } from 'i18next';
import { KeyRound } from 'lucide-react';
import React from 'react';

import { authenticationApi } from '@/api/authentication-api';
import GoogleIcon from '@/assets/img/custom/auth/google-icon.svg';
import { useTelemetry } from '@/components/providers/telemetry-provider';
import { Button } from '@/components/ui/button';
import { internalErrorToast } from '@/components/ui/sonner';
import { oauth2Utils } from '@/features/connections/utils/oauth2-utils';
import { flagsHooks } from '@/hooks/flags-hooks';

import { useStartSamlLogin } from '../hooks/use-start-saml-login';

function useThirdPartyAvailability(): ThirdPartyAvailability {
  const { data: thirdPartyAuthProviders } =
    flagsHooks.useFlag<ThirdPartyAuthnProvidersToShowMap>(
      ApFlagId.THIRD_PARTY_AUTH_PROVIDERS_TO_SHOW_MAP,
    );
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const isCloud = edition === ApEdition.CLOUD;
  return {
    google: Boolean(thirdPartyAuthProviders?.google),
    saml: isCloud || Boolean(thirdPartyAuthProviders?.saml),
    samlIsCloud: isCloud,
  };
}

function useShowThirdPartyProviders(): boolean {
  const { google, saml } = useThirdPartyAvailability();
  return google || saml;
}

const ThirdPartyLogin = React.memo(
  ({ onSamlClick }: { onSamlClick: () => void }) => {
    const { data: thirdPartyRedirectUrl } = flagsHooks.useFlag<string>(
      ApFlagId.THIRD_PARTY_AUTH_PROVIDER_REDIRECT_URL,
    );
    const thirdPartyLogin = oauth2Utils.useThirdPartyLogin();
    const startSamlLogin = useStartSamlLogin();
    const { capture } = useTelemetry();
    const availability = useThirdPartyAvailability();

    const startGoogle = async (
      event: React.MouseEvent<HTMLButtonElement, MouseEvent>,
    ) => {
      event.preventDefault();
      event.stopPropagation();
      capture({
        name: TelemetryEventName.FEDERATED_LOGIN_STARTED,
        payload: { provider: 'google' },
      });
      const { loginUrl } = await authenticationApi.getFederatedAuthLoginUrl(
        ThirdPartyAuthnProviderEnum.GOOGLE,
      );
      if (!loginUrl || !thirdPartyRedirectUrl) {
        internalErrorToast();
        return;
      }
      thirdPartyLogin(loginUrl, ThirdPartyAuthnProviderEnum.GOOGLE);
    };

    const startSaml = () => {
      capture({
        name: TelemetryEventName.FEDERATED_LOGIN_STARTED,
        payload: { provider: 'saml' },
      });
      if (availability.samlIsCloud) {
        onSamlClick();
        return;
      }
      startSamlLogin();
    };

    if (!availability.google && !availability.saml) {
      return null;
    }

    return (
      <div className="flex flex-col gap-2">
        {availability.google && (
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="w-full"
            onClick={startGoogle}
          >
            <img src={GoogleIcon} alt="" width={16} height={16} />
            {t('Continue with Google')}
          </Button>
        )}
        {availability.saml && (
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="w-full"
            onClick={startSaml}
          >
            <KeyRound className="size-4" aria-hidden />
            {t('Continue with SSO')}
          </Button>
        )}
      </div>
    );
  },
);

ThirdPartyLogin.displayName = 'ThirdPartyLogin';

export {
  ThirdPartyLogin,
  useShowThirdPartyProviders,
  useThirdPartyAvailability,
};

type ThirdPartyAvailability = {
  google: boolean;
  saml: boolean;
  samlIsCloud: boolean;
};
