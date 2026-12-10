import {
  OAuth2Property,
  PieceAuthProperty,
  PropertyType,
  DEFAULT_CONNECTION_DISPLAY_NAME,
  OAuth2Props,
} from '@activepieces/pieces-framework';
import {
  AppConnectionType,
  BOTH_CLIENT_CREDENTIALS_AND_AUTHORIZATION_CODE,
  OAuth2GrantType,
} from '@activepieces/shared';
import deepEqual from 'deep-equal';
import { t } from 'i18next';

import { RadioGroupList } from '@/components/custom/radio-group-list';
import { Button } from '@/components/ui/button';
import {
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  OAuth2App,
  PiecesOAuth2AppsMap,
  oauth2Utils,
} from '@/features/connections';
import { formatUtils } from '@/lib/format-utils';

export function MutliAuthList({
  options,
  setSelectedItem,
  confirmSelectedItem,
  onBack,
  selectedItem,
}: MutliAuthListProps) {
  const selectedOption = options.find((option) =>
    deepEqual(option.value, selectedItem),
  );

  return (
    <>
      <DialogHeader className="mb-0">
        <DialogTitle>{t('Choose how to connect')}</DialogTitle>
      </DialogHeader>
      <RadioGroupList
        items={options}
        onChange={setSelectedItem}
        value={selectedOption?.value ?? null}
      />
      <DialogFooter className="mt-0">
        <Button type="button" variant="outline" onClick={onBack}>
          {t('Back')}
        </Button>
        <Button type="button" onClick={() => confirmSelectedItem()}>
          {t('Continue')}
        </Button>
      </DialogFooter>
    </>
  );
}

export function getAuthOptions({
  pieceAuth,
  piecesOAuth2AppsMap,
  pieceName,
  pieceDisplayName,
}: {
  pieceAuth: PieceAuthProperty[];
  piecesOAuth2AppsMap: PiecesOAuth2AppsMap;
  pieceName: string;
  pieceDisplayName: string;
}): AuthOption[] {
  return pieceAuth.flatMap((auth) => {
    if (auth.type === PropertyType.OAUTH2) {
      return createOAuth2Options({
        auth,
        predefinedOAuth2App: oauth2Utils.getPredefinedOAuth2App(
          piecesOAuth2AppsMap,
          pieceName,
        ),
        pieceDisplayName,
      });
    }
    const displayName = getDisplayName(auth);
    return {
      label: displayName,
      switchLabel: t('Use {method} instead', { method: displayName }),
      value: { authProperty: auth, grantType: null, oauth2App: null },
      description: '',
    };
  });
}

function getDisplayName(auth: PieceAuthProperty): string {
  if (auth.displayName !== DEFAULT_CONNECTION_DISPLAY_NAME) {
    return auth.displayName;
  }
  return formatUtils.convertEnumToHumanReadable(auth.type);
}

function createOAuth2Options({
  auth,
  predefinedOAuth2App,
  pieceDisplayName,
}: {
  auth: OAuth2Property<OAuth2Props>;
  predefinedOAuth2App: OAuth2App | null;
  pieceDisplayName: string;
}): AuthOption[] {
  const grantType = auth.grantType ?? OAuth2GrantType.AUTHORIZATION_CODE;
  const emptyOAuth2App: OAuth2App = {
    oauth2Type: AppConnectionType.OAUTH2,
    clientId: null,
  };
  const allowsCode =
    grantType === OAuth2GrantType.AUTHORIZATION_CODE ||
    grantType === BOTH_CLIENT_CREDENTIALS_AND_AUTHORIZATION_CODE;
  const allowsClientCredentials =
    grantType === OAuth2GrantType.CLIENT_CREDENTIALS ||
    grantType === BOTH_CLIENT_CREDENTIALS_AND_AUTHORIZATION_CODE;

  const predefined: AuthOption[] =
    predefinedOAuth2App && allowsCode
      ? [
          {
            label: t('Sign in with {app}', { app: pieceDisplayName }),
            switchLabel: t('Sign in with {app} instead', {
              app: pieceDisplayName,
            }),
            value: {
              authProperty: auth,
              grantType: OAuth2GrantType.AUTHORIZATION_CODE,
              oauth2App: predefinedOAuth2App,
            },
            description: t('Recommended. Nothing to set up.'),
          },
        ]
      : [];
  const ownApp: AuthOption[] = allowsCode
    ? [
        {
          label: t('Your own OAuth app'),
          switchLabel: t('Use your own OAuth app instead'),
          value: {
            authProperty: auth,
            grantType: OAuth2GrantType.AUTHORIZATION_CODE,
            oauth2App: emptyOAuth2App,
          },
          description: t('Sign in with a client ID and secret you created.'),
        },
      ]
    : [];
  const clientCredentials: AuthOption[] = allowsClientCredentials
    ? [
        {
          label: t('Client credentials'),
          switchLabel: t('Use client credentials instead'),
          value: {
            authProperty: auth,
            grantType: OAuth2GrantType.CLIENT_CREDENTIALS,
            oauth2App: emptyOAuth2App,
          },
          description: t(
            'Server to server, with no sign-in window. For backend integrations.',
          ),
        },
      ]
    : [];
  return [...predefined, ...ownApp, ...clientCredentials];
}

export type AuthListItem =
  | {
      authProperty: Exclude<PieceAuthProperty, OAuth2Property<any>>;
      grantType: null;
      oauth2App: null;
    }
  | {
      authProperty: OAuth2Property<OAuth2Props>;
      grantType: OAuth2GrantType;
      oauth2App: OAuth2App;
    };

export type AuthOption = {
  label: string;
  switchLabel: string;
  value: AuthListItem;
  description: string;
};

type MutliAuthListProps = {
  options: AuthOption[];
  setSelectedItem: (auth: AuthListItem) => void;
  confirmSelectedItem: () => void;
  onBack: () => void;
  selectedItem: AuthListItem;
};
