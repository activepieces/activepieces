import { isNil } from '@activepieces/core-utils';
import {
  PieceAuthProperty,
  PieceMetadataModel,
  PieceMetadataModelSummary,
  PropertyType,
} from '@activepieces/pieces-framework';
import { ApFlagId, formErrors, OAuth2GrantType } from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { adminLayout } from '@/app/components/admin';
import { CopyToClipboardInput } from '@/components/custom/clipboard/copy-to-clipboard';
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
import { oauthAppsMutations, oauthAppsQueries } from '@/features/connections';
import { PieceIcon } from '@/features/pieces';
import { flagsHooks } from '@/hooks/flags-hooks';
import { cn } from '@/lib/utils';

type AnyPiece = PieceMetadataModelSummary | PieceMetadataModel;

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
    ? t('Through the Activepieces app')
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
          key={open ? 'open' : 'closed'}
          piece={piece}
          disabled={disabled}
          onClose={() => onOpenChange(false)}
        />
      </SheetContent>
    </Sheet>
  );
};

PieceOAuthSheet.displayName = 'PieceOAuthSheet';

const OAuthAppFormSchema = z
  .object({
    choice: z.enum(['default', 'own']),
    clientId: z.string(),
    clientSecret: z.string(),
    replaceSecret: z.boolean(),
  })
  .superRefine((values, ctx) => {
    if (values.choice !== 'own') return;
    if (values.clientId.trim().length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['clientId'],
        message: formErrors.required,
      });
    }
    if (values.replaceSecret && values.clientSecret.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['clientSecret'],
        message: formErrors.required,
      });
    }
  });

type OAuthAppFormValues = z.infer<typeof OAuthAppFormSchema>;

function PieceOAuthEditor({
  piece,
  disabled,
  onClose,
}: {
  piece: AnyPiece;
  disabled?: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: appsMap } = oauthAppsQueries.usePiecesOAuth2AppsMap();
  const { oauth2App, refetch } = oauthAppsQueries.useOAuthAppConfigured(
    piece.name,
  );
  const { data: redirectUrl } = flagsHooks.useFlag<string>(
    ApFlagId.THIRD_PARTY_AUTH_PROVIDER_REDIRECT_URL,
  );
  const hasCloudApp = !isNil(appsMap?.[piece.name]?.cloudOAuth2App);
  const hasPlatformApp = !isNil(oauth2App);

  const form = useForm<OAuthAppFormValues>({
    resolver: zodResolver(OAuthAppFormSchema),
    values: {
      choice: hasPlatformApp ? 'own' : 'default',
      clientId: oauth2App?.clientId ?? '',
      clientSecret: '',
      replaceSecret: !hasPlatformApp,
    },
    resetOptions: { keepDirtyValues: true },
  });
  const choice = form.watch('choice');
  const replaceSecret = form.watch('replaceSecret');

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

  const onSubmit = (values: OAuthAppFormValues) => {
    if (disabled) return;
    if (values.choice === 'own') {
      const clientIdChanged =
        hasPlatformApp && values.clientId.trim() !== oauth2App.clientId;
      if (clientIdChanged && !values.replaceSecret) {
        form.setValue('replaceSecret', true, { shouldDirty: true });
        form.setError('clientSecret', { message: formErrors.required });
        return;
      }
      if (!values.replaceSecret) {
        onClose();
        return;
      }
      upsert({
        pieceName: piece.name,
        clientId: values.clientId.trim(),
        clientSecret: values.clientSecret,
      });
      return;
    }
    if (hasPlatformApp) {
      deleteApp(oauth2App.id);
    }
  };

  const options: {
    value: OAuthAppFormValues['choice'];
    label: string;
    description: string;
  }[] = [
    hasCloudApp
      ? {
          value: 'default',
          label: t('Activepieces app'),
          description: t(
            'Works right away. People see "Activepieces" when signing in.',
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
              {replaceSecret ? (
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
                          autoFocus={hasPlatformApp}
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
    </Form>
  );
}
