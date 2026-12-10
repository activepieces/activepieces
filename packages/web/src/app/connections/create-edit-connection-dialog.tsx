import { isNil } from '@activepieces/core-utils';
import {
  getAuthPropertyForValue,
  PieceAuthProperty,
  PieceMetadataModel,
  PieceMetadataModelSummary,
  PropertyType,
} from '@activepieces/pieces-framework';
import {
  ApFlagId,
  AppConnectionScope,
  AppConnectionType,
  AppConnectionWithoutSensitiveData,
  OAuth2GrantType,
  UpsertAppConnectionRequestBody,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import deepEqual from 'deep-equal';
import { t } from 'i18next';
import { useRef, useState } from 'react';
import { Resolver, useForm } from 'react-hook-form';

import { LogoPlate } from '@/components/custom/logo-plate';
import { ApMarkdown } from '@/components/custom/markdown';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormError,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SkeletonList } from '@/components/ui/skeleton';
import {
  ProjectSelector,
  appConnectionsMutations,
  oauthAppsQueries,
  oauth2Utils,
  PiecesOAuth2AppsMap,
  newConnectionUtils,
} from '@/features/connections';
import { formUtils } from '@/features/pieces';
import { projectCollectionUtils } from '@/features/projects';
import { flagsHooks } from '@/hooks/flags-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

import {
  ShareConnectionConfirm,
  connectionSharing,
} from '../routes/platform/connections/connection-sharing';

import { BasicAuthConnectionSettings } from './basic-secret-connection-settings';
import { CustomAuthConnectionSettings } from './custom-auth-connection-settings';
import {
  AuthListItem,
  AuthOption,
  MutliAuthList,
  getAuthOptions,
} from './multi-auth-list';
import {
  OAuth2ConnectionSettings,
  OAuth2SignInHandle,
} from './oauth2-connection-settings';
import { OIDCConnectionSettings } from './oidc-connection-settings';
import {
  SecretManagerFormControl,
  SecretManagerFormState,
  SecretManagerProvider,
} from './secret-input';
import { SecretTextConnectionSettings } from './secret-text-connection-settings';

function CreateOrEditConnectionSection({
  piece,
  reconnectConnection,
  isGlobalConnection,
  externalIdComingFromSdk,
  setOpen,
  selectedAuth,
  alternatives,
  onSwitchAuth,
  onShowAllMethods,
  projectId: projectIdOverride,
}: CreateOrEditConnectionSectionProps) {
  const showNameField =
    isNil(externalIdComingFromSdk) || externalIdComingFromSdk === '';
  const formSchema = formUtils.buildConnectionSchema(
    selectedAuth.authProperty,
    {
      isGlobalConnection,
      showConnectionNameField: showNameField,
    },
  );
  const { externalId, displayName } = newConnectionUtils.getConnectionName(
    piece,
    reconnectConnection,
    externalIdComingFromSdk,
  );
  const { data: redirectUrl } = flagsHooks.useFlag<string>(
    ApFlagId.THIRD_PARTY_AUTH_PROVIDER_REDIRECT_URL,
  );
  const { data: publicUrl } = flagsHooks.useFlag<string>(ApFlagId.PUBLIC_URL);
  const form = useForm<ConnectionFormValues>({
    defaultValues: {
      request: {
        ...newConnectionUtils.createDefaultValues({
          auth: selectedAuth.authProperty,
          suggestedExternalId: externalId,
          suggestedDisplayName: displayName,
          pieceName: piece.name,
          oauth2App: selectedAuth.oauth2App,
          grantType: selectedAuth.grantType,
          redirectUrl: redirectUrl ?? '',
          projectId: projectIdOverride ?? undefined,
        }),
        ...(isGlobalConnection ? { scope: AppConnectionScope.PLATFORM } : {}),
        projectIds: reconnectConnection?.projectIds ?? [],
        preSelectForNewProjects:
          reconnectConnection?.preSelectForNewProjects ?? false,
        pieceVersion: piece.version,
      },
    },
    mode: 'onChange',
    reValidateMode: 'onChange',
    resolver: zodResolver(
      formSchema,
    ) as unknown as Resolver<ConnectionFormValues>,
  });

  const [errorMessage, setErrorMessage] = useState('');
  const [startingSignIn, setStartingSignIn] = useState(false);
  const [secretManager, setSecretManager] = useState<SecretManagerFormState>({
    enabled: false,
    managerId: undefined,
  });
  const [managerError, setManagerError] = useState('');
  const [waitingForPopup, setWaitingForPopup] = useState(false);
  const [confirmingShare, setConfirmingShare] = useState(false);
  const signInRef = useRef<OAuth2SignInHandle>(null);

  const { mutate: upsertConnection, isPending } =
    appConnectionsMutations.useUpsertAppConnection({
      isGlobalConnection,
      reconnectConnection,
      externalIdComingFromSdk,
      setErrorMessage,
      form,
      setOpen,
    });

  const isSignInFlow =
    selectedAuth.authProperty.type === PropertyType.OAUTH2 &&
    selectedAuth.grantType !== OAuth2GrantType.CLIENT_CREDENTIALS;

  const upsert = () => {
    setConfirmingShare(false);
    upsertConnection(undefined, {
      onError: () => signInRef.current?.clearCode(),
    });
  };

  const sharesOnCreate = (request: ConnectionFormValues['request']) =>
    isGlobalConnection &&
    isNil(reconnectConnection) &&
    (request.projectIds.length > 0 || request.preSelectForNewProjects);

  const save = () => {
    setWaitingForPopup(false);
    return form.handleSubmit(
      (values) => {
        if (sharesOnCreate(values.request)) {
          setConfirmingShare(true);
          return;
        }
        upsert();
      },
      () => {
        if (isSignInFlow) {
          signInRef.current?.clearCode();
          setErrorMessage(t('Check the fields above, then connect again.'));
        }
      },
    )();
  };

  const onPrimary = async () => {
    if (
      hasSecretFields(selectedAuth) &&
      secretManager.enabled &&
      !secretManager.managerId
    ) {
      setManagerError(t('Choose a secret manager'));
      return;
    }
    setManagerError('');
    if (!isSignInFlow) {
      await save();
      return;
    }
    setErrorMessage('');
    setWaitingForPopup(false);
    setStartingSignIn(true);
    const result = await signInRef.current?.signIn();
    setStartingSignIn(false);
    if (result?.kind === 'blocked') {
      setErrorMessage(t('Allow pop-ups for this site, then connect again.'));
    } else if (result?.kind === 'error') {
      setErrorMessage(result.message);
    } else if (result?.kind === 'opened') {
      setWaitingForPopup(true);
    }
  };

  const publicOrigin = publicUrl ?? window.location.origin;
  const oidcIssuerUrl = publicOrigin.replace(/\/$/, '');
  const oidcIssuerHost = oidcIssuerUrl.replace(/^https?:\/\//, '');
  const primaryLabel = isSignInFlow
    ? reconnectConnection
      ? t('Reconnect {app}', { app: piece.displayName })
      : t('Connect {app}', { app: piece.displayName })
    : reconnectConnection
    ? t('Reconnect')
    : t('Connect');

  return (
    <>
      {confirmingShare && (
        <CreateShareConfirm
          connectionName={form.getValues('request.displayName')}
          projectIds={form.getValues('request.projectIds')}
          preSelectForNewProjects={form.getValues(
            'request.preSelectForNewProjects',
          )}
          onBack={() => setConfirmingShare(false)}
          onConfirm={upsert}
        />
      )}
      <div className={cn('contents', confirmingShare && 'hidden')}>
        <ConnectionDialogHeader
          piece={piece}
          reconnectConnection={reconnectConnection}
        />
        <Form {...form}>
          <form
            className="flex min-h-0 flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              onPrimary();
            }}
          >
            <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-1 py-1">
              {selectedAuth.authProperty.description && (
                <div className="text-sm text-gray-11">
                  <ApMarkdown
                    markdown={selectedAuth.authProperty.description}
                    variables={{
                      redirectUrl: redirectUrl ?? '',
                      platformId: authenticationSession.getPlatformId() ?? '',
                      projectId: authenticationSession.getProjectId() ?? '',
                      frontendUrl: oidcIssuerUrl,
                      frontendHost: oidcIssuerHost,
                    }}
                  />
                </div>
              )}
              {showNameField && (
                <FormField
                  name="request.displayName"
                  control={form.control}
                  render={({ field }) => (
                    <FormItem className="flex flex-col gap-2">
                      <FormLabel htmlFor="displayName" showRequiredIndicator>
                        {t('Connection name')}
                      </FormLabel>
                      <FormControl>
                        <Input {...field} id="displayName" type="text" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
              {isGlobalConnection && isNil(reconnectConnection) && (
                <>
                  <ProjectSelector
                    control={form.control}
                    name="request.projectIds"
                  />
                  <FormField
                    control={form.control}
                    name="request.preSelectForNewProjects"
                    render={({ field }) => (
                      <FormItem className="flex flex-row items-center gap-3">
                        <Checkbox
                          id="preSelectForNewProjects"
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                        <Label
                          htmlFor="preSelectForNewProjects"
                          className="cursor-pointer"
                        >
                          {t('Include by default in new projects')}
                        </Label>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="request.externalId"
                    render={({ field }) => (
                      <FormItem className="flex flex-col gap-2">
                        <FormLabel>{t('External ID')}</FormLabel>
                        <Input {...field} />
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </>
              )}
              {hasSecretFields(selectedAuth) && (
                <SecretManagerFormControl
                  state={secretManager}
                  onChange={setSecretManager}
                  error={managerError}
                />
              )}
              <SecretManagerProvider state={secretManager}>
                <div className="flex flex-col gap-4">
                  <ConnectionSettings
                    selectedAuth={selectedAuth}
                    piece={piece}
                    signInRef={signInRef}
                    onSignedIn={save}
                  />
                </div>
              </SecretManagerProvider>
            </div>
            {waitingForPopup && !errorMessage && (
              <p role="status" className="px-1 text-sm text-gray-11">
                {t('Finish signing in the pop-up window.')}
              </p>
            )}
            {errorMessage && (
              <FormError
                formMessageId="create-connection-server-error-message"
                className="px-1 text-left"
                role="alert"
              >
                {errorMessage}
              </FormError>
            )}
            <DialogFooter className="mt-0 px-1 sm:items-center">
              {alternatives.length > 0 && (
                <Button
                  type="button"
                  variant="link"
                  className="h-auto px-0 sm:mr-auto"
                  onClick={() =>
                    alternatives.length === 1
                      ? onSwitchAuth(alternatives[0].value)
                      : onShowAllMethods()
                  }
                >
                  {alternatives.length === 1
                    ? alternatives[0].switchLabel
                    : t('Use another sign-in method')}
                </Button>
              )}
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  {t('Cancel')}
                </Button>
              </DialogClose>
              <Button
                type="submit"
                loading={startingSignIn || isPending}
                {...adminControl(AdminControl.CONNECTIONS_CONNECTION_SUBMIT)}
              >
                {primaryLabel}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </div>
    </>
  );
}

function CreateShareConfirm({
  connectionName,
  projectIds,
  preSelectForNewProjects,
  onBack,
  onConfirm,
}: CreateShareConfirmProps) {
  const { data: projects } = projectCollectionUtils.useAll();
  return (
    <ShareConnectionConfirm
      connectionName={connectionName}
      access={connectionSharing.addedAccess({
        before: { projectIds: [], preSelectForNewProjects: false },
        after: { projectIds, preSelectForNewProjects },
        projects: projects ?? [],
      })}
      onBack={onBack}
      onConfirm={onConfirm}
    />
  );
}

function ConnectionDialogHeader({
  piece,
  reconnectConnection,
}: {
  piece: PieceMetadataModelSummary | PieceMetadataModel;
  reconnectConnection: AppConnectionWithoutSensitiveData | null;
}) {
  return (
    <DialogHeader className="mb-0 px-1">
      <DialogTitle className="flex min-w-0 items-center gap-2 pr-8">
        <LogoPlate src={piece.logoUrl} alt="" size="xs" />
        <span className="truncate">
          {reconnectConnection
            ? t('Reconnect {name}', { name: reconnectConnection.displayName })
            : t('Connect {app}', { app: piece.displayName })}
        </span>
      </DialogTitle>
    </DialogHeader>
  );
}

function hasSecretFields(selectedAuth: AuthListItem): boolean {
  switch (selectedAuth.authProperty.type) {
    case PropertyType.SECRET_TEXT:
    case PropertyType.BASIC_AUTH:
    case PropertyType.CUSTOM_AUTH:
      return true;
    case PropertyType.OAUTH2:
      return selectedAuth.oauth2App?.oauth2Type === AppConnectionType.OAUTH2;
    default:
      return false;
  }
}

function ConnectionSettings({
  selectedAuth,
  piece,
  signInRef,
  onSignedIn,
}: ConnectionSettingsProps) {
  switch (selectedAuth.authProperty.type) {
    case PropertyType.SECRET_TEXT:
      return (
        <SecretTextConnectionSettings
          authProperty={selectedAuth.authProperty}
        />
      );
    case PropertyType.BASIC_AUTH:
      return (
        <BasicAuthConnectionSettings authProperty={selectedAuth.authProperty} />
      );
    case PropertyType.CUSTOM_AUTH:
      return (
        <CustomAuthConnectionSettings
          authProperty={selectedAuth.authProperty}
        />
      );
    case PropertyType.OIDC:
      return (
        <OIDCConnectionSettings authProperty={selectedAuth.authProperty} />
      );
    case PropertyType.OAUTH2:
      if (isNil(selectedAuth.grantType) || isNil(selectedAuth.oauth2App)) {
        return <div>Error: Grant type and OAuth2 app are required</div>;
      }
      return (
        <OAuth2ConnectionSettings
          ref={signInRef}
          authProperty={selectedAuth.authProperty}
          piece={piece}
          grantType={selectedAuth.grantType}
          oauth2App={selectedAuth.oauth2App}
          onSignedIn={onSignedIn}
        />
      );
  }
}

function CreateOrEditConnectionDialogContent(
  props: CreateOrEditConnectionDialogContentProps,
) {
  const piece = props.piece;
  const [selectedAuth, setSelectedAuth] = useState<AuthListItem | null>(
    piece.auth
      ? getInitiallySelectedAuthListItem(
          piece.auth,
          props.reconnectConnection,
          props.piecesOAuth2AppsMap,
          piece.name,
        )
      : null,
  );
  const [showMultiAuthList, setShowMultiAuthList] = useState(false);
  if (isNil(piece.auth) || isNil(selectedAuth)) {
    return null;
  }
  const options = getAuthOptions({
    pieceAuth: Array.isArray(piece.auth) ? piece.auth : [piece.auth],
    piecesOAuth2AppsMap: props.piecesOAuth2AppsMap,
    pieceName: piece.name,
    pieceDisplayName: piece.displayName,
  });
  const selectedIndex = options.findIndex((option) =>
    deepEqual(option.value, selectedAuth),
  );
  const alternatives = options.filter((_, index) => index !== selectedIndex);
  if (showMultiAuthList) {
    return (
      <MutliAuthList
        options={options}
        selectedItem={selectedAuth}
        setSelectedItem={setSelectedAuth}
        onBack={() => setShowMultiAuthList(false)}
        confirmSelectedItem={() => setShowMultiAuthList(false)}
      />
    );
  }
  return (
    <CreateOrEditConnectionSection
      {...props}
      key={selectedIndex}
      selectedAuth={selectedAuth}
      alternatives={alternatives}
      onSwitchAuth={setSelectedAuth}
      onShowAllMethods={() => setShowMultiAuthList(true)}
    />
  );
}

CreateOrEditConnectionDialogContent.displayName =
  'CreateOrEditConnectionDialogContent';

function CreateOrEditConnectionDialog({
  piece,
  open,
  setOpen,
  reconnectConnection,
  isGlobalConnection,
  externalIdComingFromSdk,
  projectId: projectIdOverride,
}: ConnectionDialogProps) {
  const { data: piecesOAuth2AppsMap, isPending: loadingPiecesOAuth2AppsMap } =
    oauthAppsQueries.usePiecesOAuth2AppsMap();
  return (
    <Dialog open={open} onOpenChange={(open) => setOpen(open)} key={piece.name}>
      <DialogContent
        onInteractOutside={(e) => e.preventDefault()}
        className="flex max-h-[85dvh] w-[calc(100%-2rem)] flex-col gap-4 p-5 sm:max-w-[600px]"
      >
        {loadingPiecesOAuth2AppsMap && hasOAuth2PieceAuth(piece) ? (
          <>
            <ConnectionDialogHeader
              piece={piece}
              reconnectConnection={reconnectConnection}
            />
            <SkeletonList numberOfItems={4} className="h-7 mt-2"></SkeletonList>
          </>
        ) : (
          <CreateOrEditConnectionDialogContent
            piece={piece}
            piecesOAuth2AppsMap={piecesOAuth2AppsMap ?? {}}
            setOpen={setOpen}
            reconnectConnection={reconnectConnection}
            isGlobalConnection={isGlobalConnection}
            externalIdComingFromSdk={externalIdComingFromSdk}
            projectId={projectIdOverride}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
function hasOAuth2PieceAuth(
  piece: PieceMetadataModelSummary | PieceMetadataModel,
) {
  if (isNil(piece.auth)) {
    return false;
  }
  if (Array.isArray(piece.auth)) {
    return piece.auth.some((auth) => auth.type === PropertyType.OAUTH2);
  }
  return piece.auth.type === PropertyType.OAUTH2;
}

CreateOrEditConnectionDialog.displayName = 'CreateOrEditConnectionDialog';
export { CreateOrEditConnectionDialog, CreateOrEditConnectionDialogContent };

function getInitallySelectedAuthProperty(
  auth: PieceAuthProperty[] | PieceAuthProperty,
  reconnectConnection: AppConnectionWithoutSensitiveData | null,
): PieceAuthProperty | undefined {
  if (Array.isArray(auth)) {
    if (reconnectConnection) {
      return getAuthPropertyForValue({
        authValueType: reconnectConnection.type,
        pieceAuth: auth,
      });
    }
    return auth.at(0);
  }
  return auth;
}

function getInitiallySelectedAuthListItem(
  auth: PieceAuthProperty[] | PieceAuthProperty,
  reconnectConnection: AppConnectionWithoutSensitiveData | null,
  piecesOAuth2AppsMap: PiecesOAuth2AppsMap,
  pieceName: string,
): AuthListItem | null {
  const authProperty = getInitallySelectedAuthProperty(
    auth,
    reconnectConnection,
  );
  if (!authProperty) {
    return null;
  }
  if (authProperty.type === PropertyType.OAUTH2) {
    return {
      authProperty,
      grantType: oauth2Utils.getGrantType(authProperty),
      oauth2App: oauth2Utils.getPredefinedOAuth2App(
        piecesOAuth2AppsMap,
        pieceName,
      ) ?? {
        oauth2Type: AppConnectionType.OAUTH2,
        clientId: null,
      },
    };
  }
  return {
    authProperty,
    grantType: null,
    oauth2App: null,
  };
}
type ConnectionDialogProps = {
  piece: PieceMetadataModelSummary | PieceMetadataModel;
  open: boolean;
  setOpen: (
    open: boolean,
    connection?: AppConnectionWithoutSensitiveData,
  ) => void;
  reconnectConnection: AppConnectionWithoutSensitiveData | null;
  isGlobalConnection: boolean;
  externalIdComingFromSdk?: string | null;
  projectId?: string | null;
};

type CreateOrEditConnectionDialogContentProps = {
  piece: PieceMetadataModelSummary | PieceMetadataModel;
  piecesOAuth2AppsMap: PiecesOAuth2AppsMap;
  reconnectConnection: AppConnectionWithoutSensitiveData | null;
  isGlobalConnection: boolean;
  externalIdComingFromSdk?: string | null;
  setOpen: (
    open: boolean,
    connection?: AppConnectionWithoutSensitiveData,
  ) => void;
  projectId?: string | null;
};

type CreateOrEditConnectionSectionProps =
  CreateOrEditConnectionDialogContentProps & {
    selectedAuth: AuthListItem;
    alternatives: AuthOption[];
    onSwitchAuth: (auth: AuthListItem) => void;
    onShowAllMethods: () => void;
  };

type CreateShareConfirmProps = {
  connectionName: string;
  projectIds: string[];
  preSelectForNewProjects: boolean;
  onBack: () => void;
  onConfirm: () => void;
};

type ConnectionSettingsProps = {
  piece: PieceMetadataModelSummary | PieceMetadataModel;
  selectedAuth: AuthListItem;
  signInRef: React.RefObject<OAuth2SignInHandle | null>;
  onSignedIn: () => void;
};

type ConnectionFormValues = {
  request: UpsertAppConnectionRequestBody & {
    projectIds: string[];
    preSelectForNewProjects: boolean;
    scope?: AppConnectionScope;
  };
};
