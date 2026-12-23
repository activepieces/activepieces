import { isNil } from '@activepieces/core-utils';
import {
  PieceAuthProperty,
  PieceMetadataModel,
  PieceMetadataModelSummary,
  PropertyType,
} from '@activepieces/pieces-framework';
import {
  ApFlagId,
  formErrors,
  OAuth2GrantType,
  OAuthApp,
  UpsertOAuth2AppRequest,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { adminLayout } from '@/app/components/admin';
import { CopyToClipboardInput } from '@/components/custom/clipboard/copy-to-clipboard';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { oauthAppsMutations, oauthAppsQueries } from '@/features/connections';
import { PieceIcon } from '@/features/pieces';
import { flagsHooks } from '@/hooks/flags-hooks';
import { cn } from '@/lib/utils';

export function usePieceConnectSummary(piece: AnyPiece): {
  label: string;
  oauthConfigurable: boolean;
} {
  const { data: appsMap } = oauthAppsQueries.usePiecesOAuth2AppsMap();
  const auths = collectAuths(piece);
  if (auths.length === 0) {
    return { label: t('No sign-in needed'), oauthConfigurable: false };
  }
  const oauth = findConfigurableOAuth(auths);
  if (isNil(oauth)) {
    const first = auths.find((auth) => auth.type !== PropertyType.OAUTH2);
    return {
      label: standaloneMethodLabel(first?.type ?? auths[0].type),
      oauthConfigurable: false,
    };
  }
  const apps = appsMap?.[piece.name];
  const oauthLabel = !isNil(apps?.platformOAuth2App)
    ? t("Through your company's own {piece} app", {
        piece: piece.displayName,
      })
    : !isNil(apps?.cloudOAuth2App)
    ? t('Through the default app')
    : t('Each person uses their own app');
  const alternative = auths
    .filter((auth) => auth.type !== PropertyType.OAUTH2)
    .map((auth) => alternativeMethodLabel(auth.type))
    .find((label) => !isNil(label));
  return {
    label: isNil(alternative)
      ? oauthLabel
      : `${oauthLabel} · ${t('or {method}', { method: alternative })}`,
    oauthConfigurable: true,
  };
}

export const PieceOAuthSheet = ({
  piece,
  open,
  onOpenChange,
  disabled,
}: {
  piece: AnyPiece;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  disabled?: boolean;
}) => {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className={cn(adminLayout.sheet.md, 'flex flex-col p-0')}>
        <SheetHeader className="px-6 py-4 border-b shrink-0 flex-row items-center gap-3 space-y-0">
          <PieceIcon
            size="lg"
            border={true}
            displayName={piece.displayName}
            logoUrl={piece.logoUrl}
            showTooltip={false}
          />
          <div className="flex flex-col gap-0.5 min-w-0">
            <SheetTitle className="text-base">
              {t('How people connect to {piece}', {
                piece: piece.displayName,
              })}
            </SheetTitle>
            <SheetDescription>
              {t('Used when anyone signs in to {piece} from a flow', {
                piece: piece.displayName,
              })}
            </SheetDescription>
          </div>
        </SheetHeader>
        <PieceOAuthEditor
          piece={piece}
          disabled={disabled}
          onClose={() => onOpenChange(false)}
        />
      </SheetContent>
    </Sheet>
  );
};

PieceOAuthSheet.displayName = 'PieceOAuthSheet';

function collectAuths(piece: AnyPiece): PieceAuthProperty[] {
  if (isNil(piece.auth)) return [];
  return Array.isArray(piece.auth) ? piece.auth : [piece.auth];
}

function findConfigurableOAuth(auths: PieceAuthProperty[]) {
  return auths.find(
    (auth) =>
      auth.type === PropertyType.OAUTH2 &&
      auth.grantType !== OAuth2GrantType.CLIENT_CREDENTIALS,
  );
}

function alternativeMethodLabel(type: PropertyType): string | null {
  switch (type) {
    case PropertyType.SECRET_TEXT:
      return t('an API key');
    case PropertyType.BASIC_AUTH:
      return t('a username and password');
    case PropertyType.CUSTOM_AUTH:
      return t('custom credentials');
    default:
      return null;
  }
}

function standaloneMethodLabel(type: PropertyType): string {
  switch (type) {
    case PropertyType.SECRET_TEXT:
      return t('With an API key');
    case PropertyType.BASIC_AUTH:
      return t('With a username and password');
    case PropertyType.CUSTOM_AUTH:
      return t('With custom credentials');
    default:
      return t('With custom credentials');
  }
}

function PieceOAuthEditor({
  piece,
  disabled,
  onClose,
}: {
  piece: AnyPiece;
  disabled?: boolean;
  onClose: () => void;
}) {
  const { oauth2App, refetch, isLoading } =
    oauthAppsQueries.useOAuthAppConfigured(piece.name);
  if (isLoading) {
    return (
      <div className="flex flex-1 flex-col gap-4 p-6">
        <Skeleton className="h-36 w-full rounded-xl" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }
  return (
    <PieceOAuthForm
      piece={piece}
      savedApp={oauth2App ?? null}
      refetch={refetch}
      disabled={disabled}
      onClose={onClose}
    />
  );
}

function PieceOAuthForm({
  piece,
  savedApp,
  refetch,
  disabled,
  onClose,
}: {
  piece: AnyPiece;
  savedApp: OAuthApp | null;
  refetch: () => void;
  disabled?: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: appsMap } = oauthAppsQueries.usePiecesOAuth2AppsMap();
  const { data: redirectUrl } = flagsHooks.useFlag<string>(
    ApFlagId.THIRD_PARTY_AUTH_PROVIDER_REDIRECT_URL,
  );
  const [pendingChange, setPendingChange] = useState<OAuthAppChange | null>(
    null,
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const hasCloudApp = !isNil(appsMap?.[piece.name]?.cloudOAuth2App);
  const savedClientId = savedApp?.clientId ?? null;
  const schema = useMemo(
    () => oauthAppFormSchema(savedClientId),
    [savedClientId],
  );

  const form = useForm<OAuthAppFormValues>({
    resolver: zodResolver(schema),
    values: {
      choice: isNil(savedApp) ? 'default' : 'own',
      clientId: savedClientId ?? '',
      clientSecret: '',
      replaceSecret: false,
    },
    resetOptions: { keepDirtyValues: true },
  });
  const [choice, clientId, replaceSecret] = form.watch([
    'choice',
    'clientId',
    'replaceSecret',
  ]);
  const secretNeeded = needsNewSecret({
    savedClientId,
    clientId,
    replaceSecret,
  });

  const invalidateOAuthQueries = () => {
    queryClient
      .invalidateQueries({ queryKey: ['oauth-apps'] })
      .catch(() => undefined);
    queryClient
      .invalidateQueries({ queryKey: ['oauth2-apps-configured'] })
      .catch(() => undefined);
  };
  const setOpen = (open: boolean) => {
    if (!open) onClose();
  };
  const { mutate: upsert, isPending: isUpserting } =
    oauthAppsMutations.useUpsertOAuthApp(
      refetch,
      setOpen,
      invalidateOAuthQueries,
    );
  const { mutate: deleteApp, isPending: isDeleting } =
    oauthAppsMutations.useDeleteOAuthApp(invalidateOAuthQueries, setOpen);
  const isPending = isUpserting || isDeleting;

  const applyChange = (change: OAuthAppChange) => {
    switch (change.kind) {
      case 'none':
        onClose();
        return;
      case 'delete':
        deleteApp(change.appId);
        return;
      case 'upsert':
        upsert(change.request);
        return;
    }
  };

  const onSubmit = (values: OAuthAppFormValues) => {
    if (disabled) return;
    const change = planOAuthAppChange({
      values,
      pieceName: piece.name,
      savedApp,
    });
    if (breaksExistingConnections(change)) {
      setPendingChange(change);
      setConfirmOpen(true);
      return;
    }
    applyChange(change);
  };

  const options: {
    value: OAuthAppFormValues['choice'];
    label: string;
    description: string;
  }[] = [
    hasCloudApp
      ? {
          value: 'default',
          label: t('Default app'),
          description: t(
            "Works right away. People see the default app's name, not yours, when signing in.",
          ),
        }
      : {
          value: 'default',
          label: t('Each person uses their own app'),
          description: t(
            'Everyone enters their own client ID and secret when they connect.',
          ),
        },
    {
      value: 'own',
      label: t("Your company's own app"),
      description: t(
        "People see your app's name. You manage the app in {piece}.",
        { piece: piece.displayName },
      ),
    },
  ];
  const confirmation = isNil(pendingChange)
    ? null
    : confirmationCopy({ change: pendingChange, piece });

  return (
    <Form {...form}>
      <form
        className="flex flex-1 flex-col min-h-0"
        onSubmit={form.handleSubmit(onSubmit)}
      >
        <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-6">
          <FormField
            control={form.control}
            name="choice"
            render={({ field }) => (
              <FormItem>
                <FormControl>
                  <RadioGroup
                    value={field.value}
                    onValueChange={field.onChange}
                    disabled={disabled}
                    className="gap-0 rounded-xl border overflow-hidden"
                  >
                    {options.map((option, index) => (
                      <label
                        key={option.value}
                        className={cn(
                          'flex items-start gap-3 px-5 py-4 cursor-pointer',
                          index < options.length - 1 && 'border-b',
                          field.value === option.value && 'bg-gray-3/50',
                          disabled && 'cursor-not-allowed',
                        )}
                      >
                        <RadioGroupItem
                          value={option.value}
                          className="mt-0.5"
                        />
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <span className="text-sm font-medium">
                            {option.label}
                          </span>
                          <span className="text-sm text-gray-11">
                            {option.description}
                          </span>
                        </div>
                      </label>
                    ))}
                  </RadioGroup>
                </FormControl>
              </FormItem>
            )}
          />

          {choice === 'own' && (
            <div className="flex flex-col gap-4">
              <span className="text-sm font-semibold">{t('Your app')}</span>
              <FormField
                control={form.control}
                name="clientId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel showRequiredIndicator>
                      {t('Client ID')}
                    </FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        className="font-mono"
                        disabled={disabled}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {secretNeeded ? (
                <FormField
                  control={form.control}
                  name="clientSecret"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel showRequiredIndicator>
                        {t('Client secret')}
                      </FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          type="password"
                          className="font-mono"
                          disabled={disabled}
                          autoFocus={replaceSecret}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ) : (
                <div className="flex flex-col gap-2">
                  <Label htmlFor="oauth-client-secret">
                    {t('Client secret')}
                  </Label>
                  <div className="relative">
                    <Input
                      id="oauth-client-secret"
                      className="font-mono pr-20"
                      value="••••••••••••••••"
                      readOnly
                      disabled={disabled}
                    />
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="absolute right-1 top-1/2 -translate-y-1/2"
                      onClick={() =>
                        form.setValue('replaceSecret', true, {
                          shouldDirty: true,
                        })
                      }
                      disabled={disabled}
                    >
                      {t('Replace')}
                    </Button>
                  </div>
                </div>
              )}
              <div className="flex flex-col gap-2">
                <Label>{t('Redirect URL')}</Label>
                <CopyToClipboardInput
                  textToCopy={redirectUrl ?? ''}
                  useInput={true}
                />
                <span className="text-sm text-gray-11">
                  {t('Paste the redirect URL into your {piece} app settings.', {
                    piece: piece.displayName,
                  })}
                </span>
              </div>
            </div>
          )}
        </div>
        <div className="px-6 py-4 border-t shrink-0 flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={isPending}
          >
            {t('Cancel')}
          </Button>
          {!disabled && (
            <Button
              type="submit"
              disabled={!form.formState.isDirty || isPending}
              loading={isPending}
            >
              {t('Save')}
            </Button>
          )}
        </div>
      </form>
      <ConfirmationDeleteDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={confirmation?.title ?? ''}
        message={confirmation?.message ?? ''}
        buttonText={confirmation?.buttonText}
        isDanger
        mutationFn={async () => {
          if (!isNil(pendingChange)) applyChange(pendingChange);
        }}
      />
    </Form>
  );
}

function oauthAppFormSchema(savedClientId: string | null) {
  return OAuthAppFormFields.superRefine((values, ctx) => {
    if (values.choice !== 'own') return;
    if (values.clientId.trim().length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['clientId'],
        message: formErrors.required,
      });
    }
    const secretNeeded = needsNewSecret({
      savedClientId,
      clientId: values.clientId,
      replaceSecret: values.replaceSecret,
    });
    if (secretNeeded && values.clientSecret.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['clientSecret'],
        message: formErrors.required,
      });
    }
  });
}

function needsNewSecret({
  savedClientId,
  clientId,
  replaceSecret,
}: {
  savedClientId: string | null;
  clientId: string;
  replaceSecret: boolean;
}): boolean {
  return (
    isNil(savedClientId) || replaceSecret || clientId.trim() !== savedClientId
  );
}

function planOAuthAppChange({
  values,
  pieceName,
  savedApp,
}: {
  values: OAuthAppFormValues;
  pieceName: string;
  savedApp: OAuthApp | null;
}): OAuthAppChange {
  if (values.choice === 'default') {
    return isNil(savedApp)
      ? { kind: 'none' }
      : { kind: 'delete', appId: savedApp.id };
  }
  const clientId = values.clientId.trim();
  const savedClientId = savedApp?.clientId ?? null;
  const secretNeeded = needsNewSecret({
    savedClientId,
    clientId,
    replaceSecret: values.replaceSecret,
  });
  if (!secretNeeded) {
    return { kind: 'none' };
  }
  return {
    kind: 'upsert',
    request: { pieceName, clientId, clientSecret: values.clientSecret },
    replacesClientId: !isNil(savedClientId) && clientId !== savedClientId,
  };
}

function breaksExistingConnections(change: OAuthAppChange): boolean {
  return (
    change.kind === 'delete' ||
    (change.kind === 'upsert' && change.replacesClientId)
  );
}

function confirmationCopy({
  change,
  piece,
}: {
  change: OAuthAppChange;
  piece: AnyPiece;
}): { title: string; message: string; buttonText: string } {
  if (change.kind === 'delete') {
    return {
      title: t('Stop using your {piece} app?', { piece: piece.displayName }),
      message: t(
        'Your client ID and secret are deleted. Connections that use your app stop working when their access token expires, and people have to reconnect them.',
      ),
      buttonText: t('Stop using my app'),
    };
  }
  return {
    title: t('Change the client ID?'),
    message: t(
      'Connections that use the current client ID stop working when their access token expires, and people have to reconnect them.',
    ),
    buttonText: t('Change client ID'),
  };
}

const OAuthAppFormFields = z.object({
  choice: z.enum(['default', 'own']),
  clientId: z.string(),
  clientSecret: z.string(),
  replaceSecret: z.boolean(),
});

type AnyPiece = PieceMetadataModelSummary | PieceMetadataModel;

type OAuthAppFormValues = z.infer<typeof OAuthAppFormFields>;

type OAuthAppChange =
  | { kind: 'none' }
  | { kind: 'delete'; appId: string }
  | {
      kind: 'upsert';
      request: UpsertOAuth2AppRequest;
      replacesClientId: boolean;
    };
