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
  BOTH_CLIENT_CREDENTIALS_AND_AUTHORIZATION_CODE,
  UpsertAppConnectionRequestBody,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { t } from 'i18next';
import { ReactNode, useState } from 'react';
import { Resolver, useForm } from 'react-hook-form';

import { ApMarkdown } from '@/components/custom/markdown';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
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
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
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
import { flagsHooks } from '@/hooks/flags-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { authenticationSession } from '@/lib/authentication-session';

import { BasicAuthConnectionSettings } from './basic-secret-connection-settings';
import { CustomAuthConnectionSettings } from './custom-auth-connection-settings';
import { GlobalConnectionAccessFields } from './global-connection-access-fields';
import { MutliAuthList, AuthListItem } from './multi-auth-list';
import { OAuth2ConnectionSettings } from './oauth2-connection-settings';
import { OIDCConnectionSettings } from './oidc-connection-settings';
import { SecretTextConnectionSettings } from './secret-text-connection-settings';

function CreateOrEditConnectionSection({
  piece,
  reconnectConnection,
  isGlobalConnection,
  externalIdComingFromSdk,
  setOpen,
  selectedAuth,
  onTryAnotherMethodButtonClicked,
  showTryAnotherMethodButton,
  projectId: projectIdOverride,
  presentation = 'dialog',
  globalCreate,
}: CreateOrEditConnectionSectionProps) {
  const isInline = presentation === 'inline';
  const isGlobalCreate = !isNil(globalCreate) && isNil(reconnectConnection);
  const formSchema = formUtils.buildConnectionSchema(
    selectedAuth.authProperty,
    {
      isGlobalConnection,
      showConnectionNameField:
        isNil(externalIdComingFromSdk) || externalIdComingFromSdk === '',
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
        preSelectForNewProjects: false,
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

  const { mutate: upsertConnection, isPending } =
    appConnectionsMutations.useUpsertAppConnection({
      isGlobalConnection,
      reconnectConnection,
      externalIdComingFromSdk,
      setErrorMessage,
      form,
      setOpen,
    });

  // The OIDC issuer the server signs into the token's `iss` claim is derived from the
  // server's configured public URL (AP_FRONTEND_URL), exposed here as the PUBLIC_URL flag —
  // NOT the browser origin, which can differ behind a proxy/custom host and would make the
  // provider URL the user registers in AWS mismatch the token issuer.
  const publicOrigin = publicUrl ?? window.location.origin;
  const oidcIssuerUrl = publicOrigin.replace(/\/$/, '');
  const oidcIssuerHost = oidcIssuerUrl.replace(/^https?:\/\//, '');

  const authDescription = (
    <>
      <ApMarkdown
        markdown={selectedAuth.authProperty.description}
        variables={{
          redirectUrl: redirectUrl ?? '',
          platformId: authenticationSession.getPlatformId() ?? '',
          projectId: authenticationSession.getProjectId() ?? '',
          frontendUrl: oidcIssuerUrl,
          frontendHost: oidcIssuerHost,
        }}
      ></ApMarkdown>
      {selectedAuth.authProperty.description && <Separator className="my-4" />}
    </>
  );

  return (
    <>
      {!isInline && isGlobalCreate && (
        <DialogHeader className="mb-0 px-5">
          <DialogTitle>{t('Add a global connection')}</DialogTitle>
          <DialogDescription>
            {t('Projects you pick never see the password.')}
          </DialogDescription>
        </DialogHeader>
      )}
      {!isInline && !isGlobalCreate && (
        <DialogHeader className="mb-0">
          <DialogTitle className="px-5">
            <div className="flex items-center gap-2">
              {reconnectConnection
                ? t('Reconnect {displayName} Connection', {
                    displayName: reconnectConnection.displayName,
                  })
                : t('Connect to {displayName}', {
                    displayName: piece.displayName,
                  })}
            </div>
          </DialogTitle>
        </DialogHeader>
      )}

      <Form {...form}>
        <form className="flex flex-col gap-3">
          <ScrollArea
            className={isInline ? '' : 'px-2'}
            viewPortClassName={
              isInline
                ? 'max-h-[55vh] py-1'
                : 'max-h-[calc(70vh-180px)] px-4 py-2 mb-1'
            }
          >
            {isGlobalCreate ? (
              <div className="mb-4">{globalCreate.pieceField}</div>
            ) : (
              authDescription
            )}
            {(isNil(externalIdComingFromSdk) ||
              externalIdComingFromSdk === '') && (
              <FormField
                name="request.displayName"
                control={form.control}
                render={({ field }) => (
                  <FormItem className="flex flex-col gap-2">
                    <FormLabel
                      htmlFor="displayName"
                      showRequiredIndicator={!isGlobalCreate}
                    >
                      {isGlobalCreate ? t('Name') : t('Connection Name')}
                    </FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        required
                        id="displayName"
                        type="text"
                        placeholder={t('Connection name')}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              ></FormField>
            )}
            {isGlobalCreate && (
              <div className="my-4 flex flex-col gap-4">
                <FormField
                  control={form.control}
                  name="request.projectIds"
                  render={({ field }) => (
                    <FormItem className="flex flex-col gap-2">
                      <Label>{t('Available to')}</Label>
                      <GlobalConnectionAccessFields
                        projectIds={field.value}
                        preSelectForNewProjects={form.watch(
                          'request.preSelectForNewProjects',
                        )}
                        placeholder={t('Add a project')}
                        error={<FormMessage />}
                        onChange={({ projectIds, preSelectForNewProjects }) => {
                          field.onChange(projectIds);
                          form.setValue(
                            'request.preSelectForNewProjects',
                            preSelectForNewProjects,
                          );
                        }}
                      />
                    </FormItem>
                  )}
                />
                {globalCreate.showExternalId && (
                  <FormField
                    control={form.control}
                    name="request.externalId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('External ID')}</FormLabel>
                        <Input {...field} />
                        <FormMessage />
                      </FormItem>
                    )}
                  ></FormField>
                )}
                {authDescription}
              </div>
            )}
            {isGlobalConnection &&
              isNil(reconnectConnection) &&
              !isGlobalCreate && (
                <div className="my-4 flex flex-col gap-4">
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
                  {isNil(reconnectConnection) && (
                    <div>
                      <FormField
                        control={form.control}
                        name="request.externalId"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>{t('External ID')}</FormLabel>
                            <Input {...field} />
                            <FormMessage />
                          </FormItem>
                        )}
                      ></FormField>
                    </div>
                  )}
                </div>
              )}
            <div className="mt-3.5">
              <ConnectionSettings selectedAuth={selectedAuth} piece={piece} />
            </div>
          </ScrollArea>
          {errorMessage && (
            <FormError
              formMessageId="create-connection-server-error-message"
              className={isInline ? 'text-left px-1' : 'text-left px-6'}
            >
              {errorMessage}
            </FormError>
          )}
          {isInline ? (
            <div className="mt-0 flex gap-2 w-full">
              {showTryAnotherMethodButton && (
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={onTryAnotherMethodButtonClicked}
                >
                  {t('Try another method')}
                </Button>
              )}
              <div className="grow"></div>
              <Button
                size="sm"
                onClick={(e) => form.handleSubmit(() => upsertConnection())(e)}
                loading={isPending}
                type="submit"
                {...adminControl(AdminControl.CONNECTIONS_CONNECTION_SUBMIT)}
              >
                {reconnectConnection ? t('Reconnect') : t('Connect')}
              </Button>
            </div>
          ) : (
            <DialogFooter className="mt-0">
              <div className="mx-5 flex gap-2 w-full">
                {showTryAnotherMethodButton && (
                  <Button
                    variant="outline"
                    type="button"
                    onClick={onTryAnotherMethodButtonClicked}
                  >
                    {t('Try another method')}
                  </Button>
                )}
                <div className="grow"></div>
                <DialogClose asChild>
                  <Button variant="outline">{t('Cancel')}</Button>
                </DialogClose>
                <Button
                  onClick={(e) =>
                    form.handleSubmit(() => upsertConnection())(e)
                  }
                  loading={isPending}
                  type="submit"
                  {...adminControl(AdminControl.CONNECTIONS_CONNECTION_SUBMIT)}
                >
                  {isGlobalCreate
                    ? t('Connect to {displayName}', {
                        displayName: piece.displayName,
                      })
                    : t('Save')}
                </Button>
              </div>
            </DialogFooter>
          )}
        </form>
      </Form>
    </>
  );
}
function ConnectionSettings({ selectedAuth, piece }: ConnectionSettingsProps) {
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
          authProperty={selectedAuth.authProperty}
          piece={piece}
          grantType={selectedAuth.grantType}
          oauth2App={selectedAuth.oauth2App}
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
  if (isNil(piece.auth)) {
    return null;
  }
  const hasPredefinedOAuth2App = !isNil(
    oauth2Utils.getPredefinedOAuth2App(props.piecesOAuth2AppsMap, piece.name),
  );
  const hasMultipleAuth =
    Array.isArray(piece.auth) ||
    doesAuthPropertySupportBothGrantTypes(piece.auth) ||
    hasPredefinedOAuth2App;
  return (
    <>
      {!showMultiAuthList && selectedAuth && (
        <CreateOrEditConnectionSection
          {...props}
          selectedAuth={selectedAuth}
          onTryAnotherMethodButtonClicked={() => setShowMultiAuthList(true)}
          showTryAnotherMethodButton={hasMultipleAuth}
        />
      )}
      {showMultiAuthList && hasMultipleAuth && piece.auth && selectedAuth && (
        <MutliAuthList
          pieceName={piece.name}
          piecesOAuth2AppsMap={props.piecesOAuth2AppsMap}
          selectedItem={selectedAuth}
          pieceAuth={Array.isArray(piece.auth) ? piece.auth : [piece.auth]}
          setSelectedItem={setSelectedAuth}
          confirmSelectedItem={() => {
            setShowMultiAuthList(false);
          }}
        />
      )}
    </>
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
        className="max-h-[70vh] px-0  min-w-[450px] max-w-[450px] lg:min-w-[650px] lg:max-w-[650px] overflow-y-auto"
      >
        {loadingPiecesOAuth2AppsMap && hasOAuth2PieceAuth(piece) ? (
          <>
            <DialogHeader className="mb-0">
              <DialogTitle className="px-5">
                <div className="flex items-center gap-2">
                  {reconnectConnection
                    ? t('Reconnect {displayName} Connection', {
                        displayName: reconnectConnection.displayName,
                      })
                    : t('Connect to {displayName}', {
                        displayName: piece.displayName,
                      })}
                </div>
              </DialogTitle>
            </DialogHeader>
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
function CreateOrEditConnectionInline({
  piece,
  setOpen,
  reconnectConnection,
  isGlobalConnection,
  externalIdComingFromSdk,
  projectId: projectIdOverride,
}: InlineConnectionProps) {
  const { data: piecesOAuth2AppsMap, isPending: loadingPiecesOAuth2AppsMap } =
    oauthAppsQueries.usePiecesOAuth2AppsMap();
  if (loadingPiecesOAuth2AppsMap && hasOAuth2PieceAuth(piece)) {
    return <SkeletonList numberOfItems={4} className="h-7" />;
  }
  return (
    <CreateOrEditConnectionDialogContent
      presentation="inline"
      piece={piece}
      piecesOAuth2AppsMap={piecesOAuth2AppsMap ?? {}}
      setOpen={setOpen}
      reconnectConnection={reconnectConnection}
      isGlobalConnection={isGlobalConnection}
      externalIdComingFromSdk={externalIdComingFromSdk}
      projectId={projectIdOverride}
    />
  );
}

CreateOrEditConnectionInline.displayName = 'CreateOrEditConnectionInline';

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
export {
  CreateOrEditConnectionDialog,
  CreateOrEditConnectionDialogContent,
  CreateOrEditConnectionInline,
};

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
function doesAuthPropertySupportBothGrantTypes(
  authProperty: PieceAuthProperty | PieceAuthProperty[],
): boolean {
  if (Array.isArray(authProperty)) {
    return authProperty.some(doesAuthPropertySupportBothGrantTypes);
  }
  return (
    authProperty.type === PropertyType.OAUTH2 &&
    authProperty.grantType === BOTH_CLIENT_CREDENTIALS_AND_AUTHORIZATION_CODE
  );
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

type InlineConnectionProps = Omit<ConnectionDialogProps, 'open'>;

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
  presentation?: 'dialog' | 'inline';
  globalCreate?: GlobalCreateLayout;
};

type GlobalCreateLayout = {
  pieceField: ReactNode;
  showExternalId: boolean;
};

type CreateOrEditConnectionSectionProps =
  CreateOrEditConnectionDialogContentProps & {
    onTryAnotherMethodButtonClicked: () => void;
    showTryAnotherMethodButton: boolean;
    selectedAuth: AuthListItem;
  };

type ConnectionSettingsProps = {
  piece: PieceMetadataModelSummary | PieceMetadataModel;
  selectedAuth: AuthListItem;
};

type ConnectionFormValues = {
  request: UpsertAppConnectionRequestBody & {
    projectIds: string[];
    preSelectForNewProjects: boolean;
    scope?: AppConnectionScope;
  };
};
