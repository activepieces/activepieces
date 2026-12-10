import { isNil, tryCatch } from '@activepieces/core-utils';
import {
  OAuth2Property,
  OAuth2Props,
  PieceMetadataModel,
  PieceMetadataModelSummary,
} from '@activepieces/pieces-framework';
import {
  ApErrorParams,
  ApFlagId,
  AppConnectionType,
  ErrorCode,
  OAuth2GrantType,
  UpsertCloudOAuth2Request,
  UpsertOAuth2Request,
  UpsertPlatformOAuth2Request,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronDown } from 'lucide-react';
import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { useFormContext, UseFormReturn } from 'react-hook-form';

import { CopyToClipboardInput } from '@/components/custom/clipboard/copy-to-clipboard';
import {
  MultiSelect,
  MultiSelectContent,
  MultiSelectItem,
  MultiSelectList,
  MultiSelectSearch,
  MultiSelectTrigger,
  MultiSelectValue,
} from '@/components/custom/multi-select';
import { CommandEmpty } from '@/components/ui/command';
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Label } from '@/components/ui/label';
import { OAuth2App, oauth2Utils } from '@/features/connections';
import { appConnectionsApi } from '@/features/connections/api/app-connections';
import { flagsHooks } from '@/hooks/flags-hooks';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

import { GenericPropertiesForm } from '../builder/piece-properties/generic-properties-form';

import { SecretInput } from './secret-input';

const OAuth2ConnectionSettings = forwardRef<
  OAuth2SignInHandle,
  OAuth2ConnectionSettingsProps
>(({ authProperty, oauth2App, piece, grantType, onSignedIn }, ref) => {
  const form = useFormContext<{
    request:
      | UpsertCloudOAuth2Request
      | UpsertOAuth2Request
      | UpsertPlatformOAuth2Request;
  }>();

  const [discoveryFailed, setDiscoveryFailed] = useState(false);
  // Endpoints and credentials are fetched from the server's own metadata on Connect,
  // so the fields that would carry them stay hidden until that fails.
  const useDiscovery = !isNil(authProperty.discovery) && !discoveryFailed;

  const discoveredNames = discoveredPropNames(authProperty.discovery);
  const showScopeSelector = authProperty.scope.length > 1;
  const { data: thirdPartyUrl } = flagsHooks.useFlag<string>(
    ApFlagId.THIRD_PARTY_AUTH_PROVIDER_REDIRECT_URL,
  );
  const redirectUrl = oauth2Utils.resolveRedirectUrl({
    oauth2Type: oauth2App.oauth2Type,
    platformRedirectUrl: thirdPartyUrl ?? 'no_redirect_url_found',
  });

  const showRedirectUrlInput =
    oauth2App.oauth2Type === AppConnectionType.OAUTH2 &&
    grantType === OAuth2GrantType.AUTHORIZATION_CODE;
  const attempt = useRef(0);
  const [scopesEditing, setScopesEditing] = useState(false);
  const [scopeSearch, setScopeSearch] = useState('');
  const filteredScopes = authProperty.scope.filter((scope) =>
    scope.toLowerCase().includes(scopeSearch.toLowerCase()),
  );

  const isReadyToSignIn = async () => {
    await form.trigger();
    form.clearErrors('request.value.code');
    const errors = form.formState.errors.request;
    const values = form.getValues().request.value;
    if (errors?.displayName) {
      return false;
    }
    if (oauth2App.oauth2Type === AppConnectionType.OAUTH2 && !useDiscovery) {
      if (
        errors?.value?.client_id ||
        !form.getValues('request.value.client_secret')
      ) {
        return false;
      }
    }
    const propErrors = errors?.value?.props;
    if (
      !isNil(propErrors) &&
      !(
        useDiscovery &&
        Object.keys(propErrors).every((name) => discoveredNames.includes(name))
      )
    ) {
      return false;
    }
    if (showScopeSelector && parseScopeString(values.scope).length === 0) {
      setScopesEditing(true);
      form.setError('request.value.scope', {
        type: 'manual',
        message: t('Choose at least one permission'),
      });
      return false;
    }
    return true;
  };

  useImperativeHandle(ref, () => ({
    signIn: async () => {
      if (!(await isReadyToSignIn())) {
        return { kind: 'invalid' };
      }
      attempt.current += 1;
      const currentAttempt = attempt.current;
      const values = form.getValues().request.value;
      const scopesList = parseScopeString(values.scope);
      const result = await startSignIn({
        redirectUrl,
        oauth2Type: oauth2App.oauth2Type,
        clientId: values.client_id,
        props: values.props,
        pieceName: piece.name,
        form,
        pieceVersion: piece.version,
        scopes: scopesList.length > 0 ? scopesList : undefined,
        onDiscoveryFailed: () => setDiscoveryFailed(true),
        onCode: () => {
          if (currentAttempt === attempt.current) {
            onSignedIn();
          }
        },
      });
      return result;
    },
    clearCode: () => {
      form.setValue('request.value.code', '');
      form.setValue('request.value.code_challenge', '');
    },
  }));

  return (
    <div className="flex flex-col gap-4">
      {showRedirectUrlInput && (
        <div className="flex flex-col gap-2">
          <Label>{t('Redirect URL')}</Label>
          <CopyToClipboardInput textToCopy={redirectUrl} useInput={true} />
        </div>
      )}

      {oauth2App.oauth2Type === AppConnectionType.OAUTH2 && !useDiscovery && (
        <>
          <FormField
            name="request.value.client_id"
            control={form.control}
            render={({ field }) => (
              <FormItem className="flex flex-col gap-2">
                <FormLabel
                  className="flex items-center gap-1"
                  showRequiredIndicator
                >
                  <span>{t('Client ID')}</span>
                </FormLabel>
                <FormControl>
                  <SecretInput {...field} type="text" />
                </FormControl>
              </FormItem>
            )}
          ></FormField>
          <FormField
            name="request.value.client_secret"
            control={form.control}
            render={({ field }) => (
              <FormItem className="flex flex-col gap-2">
                <FormLabel
                  className="flex items-center gap-1"
                  showRequiredIndicator
                >
                  <span>{t('Client Secret')}</span>
                </FormLabel>
                <FormControl>
                  <SecretInput {...field} type="password" />
                </FormControl>
              </FormItem>
            )}
          ></FormField>
        </>
      )}
      {authProperty.props && (
        <GenericPropertiesForm
          prefixValue="request.value.props"
          props={authProperty.props}
          useMentionTextInput={false}
          propertySettings={null}
          dynamicPropsInfo={null}
          hiddenPropNames={useDiscovery ? discoveredNames : []}
        />
      )}

      {showScopeSelector && (
        <FormField
          name="request.value.scope"
          control={form.control}
          render={({ field }) => {
            const selected = parseScopeString(field.value);
            return (
              <FormItem className="flex flex-col gap-2">
                <FormControl>
                  <div className="flex flex-col gap-2">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setScopesEditing((v) => !v)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setScopesEditing((v) => !v);
                        }
                      }}
                      className="flex w-full items-center gap-2 text-sm font-medium cursor-pointer select-none"
                    >
                      <span className="leading-none">{t('Permissions')}</span>
                      <ChevronDown
                        className={cn(
                          'h-4 w-4 shrink-0 text-gray-11 transition-transform',
                          !scopesEditing && '-rotate-90',
                        )}
                      />
                    </div>
                    {scopesEditing && (
                      <MultiSelect
                        modal={true}
                        value={selected}
                        onValueChange={(next) => field.onChange(next.join(' '))}
                        items={authProperty.scope.map((scope) => ({
                          value: scope,
                          label: scope,
                        }))}
                        onSearch={(keyword) => setScopeSearch(keyword ?? '')}
                        onOpenChange={(open) => {
                          if (!open) {
                            setScopeSearch('');
                          }
                        }}
                      >
                        <MultiSelectTrigger>
                          {selected.length < 10 ? (
                            <MultiSelectValue
                              placeholder={t('Select permissions')}
                            />
                          ) : (
                            t('{number} items selected', {
                              number: selected.length,
                            })
                          )}
                        </MultiSelectTrigger>
                        <MultiSelectContent>
                          <MultiSelectSearch
                            placeholder={t('Search permissions')}
                          />
                          <MultiSelectList>
                            {scopeSearch === '' && (
                              <div
                                onClick={(e) => {
                                  e.stopPropagation();
                                  e.preventDefault();
                                  field.onChange(authProperty.scope.join(' '));
                                }}
                              >
                                <MultiSelectItem>
                                  {t('Select All')}
                                </MultiSelectItem>
                              </div>
                            )}
                            {filteredScopes.map((scope) => (
                              <MultiSelectItem key={scope} value={scope}>
                                <span className="truncate min-w-0">
                                  {scope}
                                </span>
                              </MultiSelectItem>
                            ))}
                            {filteredScopes.length === 0 && (
                              <CommandEmpty>
                                {t('No results found.')}
                              </CommandEmpty>
                            )}
                          </MultiSelectList>
                        </MultiSelectContent>
                      </MultiSelect>
                    )}
                  </div>
                </FormControl>
                <FormMessage />
              </FormItem>
            );
          }}
        />
      )}

    </div>
  );
});

OAuth2ConnectionSettings.displayName = 'OAuth2ConnectionSettings';
export { OAuth2ConnectionSettings, type OAuth2SignInHandle };

function parseScopeString(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  return value.split(' ').filter((scope) => scope.length > 0);
}

function discoveredPropNames(
  discovery: OAuth2Property<OAuth2Props>['discovery'],
): string[] {
  if (isNil(discovery)) {
    return [];
  }
  return [
    discovery.authUrlProp,
    discovery.tokenUrlProp,
    ...(isNil(discovery.scopesProp) ? [] : [discovery.scopesProp]),
  ];
}

async function startSignIn({
  redirectUrl,
  oauth2Type,
  clientId,
  props,
  pieceName,
  pieceVersion,
  form,
  scopes,
  onDiscoveryFailed,
  onCode,
}: StartSignInParams): Promise<OAuth2SignInResult> {
  const { data: result, error } = await tryCatch(() =>
    appConnectionsApi.getOAuth2AuthorizationUrl({
      pieceName,
      clientId,
      redirectUrl,
      pieceVersion,
      props,
      projectId: form.getValues().request.projectId,
      scopes,
    }),
  );
  if (error !== null) {
    const apError = api.isError(error)
      ? (error.response?.data as ApErrorParams | undefined)
      : undefined;
    if (apError?.code === ErrorCode.INVALID_APP_CONNECTION) {
      onDiscoveryFailed();
      return {
        kind: 'error',
        message: t('Connection failed with error {msg}', {
          msg: apError.params.error,
        }),
      };
    }
    return {
      kind: 'error',
      message: api.extractServerErrorMessage(
        error,
        t("Couldn't start the sign-in. Try again."),
      ),
    };
  }
  if (!isNil(result.discovered)) {
    form.setValue('request.value.client_id', result.discovered.client_id, {
      shouldValidate: true,
    });
    form.setValue(
      'request.value.client_secret',
      result.discovered.client_secret,
      { shouldValidate: true },
    );
    form.setValue(
      'request.value.props',
      { ...props, ...result.discovered.props },
      { shouldValidate: true },
    );
    form.setValue('request.value.resource', result.discovered.resource, {
      shouldValidate: true,
    });
    form.setValue(
      'request.value.authorization_method',
      result.discovered.authorization_method,
      { shouldValidate: true },
    );
  }
  const popup = oauth2Utils.openOAuth2Popup({
    authorizationUrl: result.authorizationUrl,
    redirectUrl,
    oauth2Type,
  });
  if (popup.blocked) {
    return { kind: 'blocked' };
  }
  popup.code
    .then((code) => {
      form.setValue('request.value.code', code);
      form.setValue('request.value.code_challenge', result.codeVerifier ?? '');
      onCode();
    })
    .catch(() => undefined);
  return { kind: 'opened' };
}

type OAuth2ConnectionSettingsProps = {
  piece: PieceMetadataModelSummary | PieceMetadataModel;
  authProperty: OAuth2Property<OAuth2Props>;
  oauth2App: OAuth2App;
  grantType: OAuth2GrantType;
  onSignedIn: () => void;
};

type OAuth2SignInResult =
  | { kind: 'opened' }
  | { kind: 'invalid' }
  | { kind: 'blocked' }
  | { kind: 'error'; message: string };

type OAuth2SignInHandle = {
  signIn: () => Promise<OAuth2SignInResult>;
  clearCode: () => void;
};

type StartSignInParams = {
  redirectUrl: string;
  oauth2Type: OAuth2App['oauth2Type'];
  clientId: string;
  props: Record<string, unknown> | undefined;
  pieceName: string;
  pieceVersion: string;
  scopes: string[] | undefined;
  form: UseFormReturn<{
    request:
      | UpsertCloudOAuth2Request
      | UpsertOAuth2Request
      | UpsertPlatformOAuth2Request;
  }>;
  onDiscoveryFailed: () => void;
  onCode: () => void;
};
