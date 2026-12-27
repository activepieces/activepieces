import {
  BROWSER_IDLE_TIMEOUT_MINUTES,
  BROWSER_MAX_DURATION_MINUTES,
  BrowserProvider,
  BrowserProviderInfo,
  ChatBrowserConnection,
  ConnectBrowserProviderRequest,
  UpdateBrowserConnectionSettingsRequest,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { t } from 'i18next';
import { useState } from 'react';
import { useForm, useFormContext } from 'react-hook-form';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { api } from '@/lib/api';
import { formatUtils } from '@/lib/format-utils';

import { BrowserConnectionScopeKind } from '../api/browser-api';
import { browserMutations } from '../hooks/browser-hooks';
import { browserUtils } from '../lib/browser-utils';

export function BrowserConnectForm({
  scope,
  providers,
  connection,
  onDone,
  onCancel,
}: {
  scope: BrowserConnectionScopeKind;
  providers: BrowserProviderInfo[];
  connection: ChatBrowserConnection | null;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const form = useForm<
    ConnectFormInput,
    unknown,
    ConnectBrowserProviderRequest
  >({
    resolver: zodResolver(ConnectBrowserProviderRequest, {
      error: timeoutIssueMessage,
    }),
    mode: 'onChange',
    defaultValues: connectDefaults({ providers, connection }),
  });
  const [needsForce, setNeedsForce] = useState(false);
  const { mutate, isPending } = browserMutations.useConnect({ scope });
  const provider = form.watch('provider');
  const providerInfo = providers.find((info) => info.provider === provider);

  const handleSubmit = (request: ConnectBrowserProviderRequest) => {
    form.clearErrors('root.serverError');
    mutate(
      { request, force: needsForce },
      {
        onSuccess: onDone,
        onError: (error) => {
          const key = api.serverErrorMessage(error);
          setNeedsForce(browserUtils.isSessionsStillRunning({ key }));
          form.setError('root.serverError', {
            type: 'manual',
            message: browserUtils.errorMessage({ key }),
          });
        },
      },
    );
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
        <FormField
          control={form.control}
          name="provider"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Provider')}</FormLabel>
              <Select value={field.value} onValueChange={field.onChange}>
                <FormControl>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {providers.map((info) => (
                    <SelectItem key={info.provider} value={info.provider}>
                      {providerName({ provider: info.provider })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        <ProviderNotes notes={providerInfo?.dashboardNotes ?? []} />
        <FormField
          control={form.control}
          name="apiKey"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('API Key')}</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  type="password"
                  autoComplete="off"
                  placeholder={t('Paste your API key')}
                  data-testid="browser-connect-api-key"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <TimeoutFields />
        <StealthField
          visible={scope === 'platform' && providerInfo?.stealth === true}
        />
        <ServerError />
        <DialogFooter>
          {onCancel && (
            <Button type="button" variant="outline" onClick={onCancel}>
              {t('Cancel')}
            </Button>
          )}
          <Button type="submit" loading={isPending}>
            {needsForce
              ? t('Replace anyway')
              : connection
              ? t('Replace key')
              : t('Connect')}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}

export function BrowserSettingsForm({
  scope,
  providers,
  connection,
  onDone,
  onReplaceKey,
}: {
  scope: BrowserConnectionScopeKind;
  providers: BrowserProviderInfo[];
  connection: ChatBrowserConnection;
  onDone: () => void;
  onReplaceKey: () => void;
}) {
  const form = useForm<
    UpdateBrowserConnectionSettingsRequest,
    unknown,
    UpdateBrowserConnectionSettingsRequest
  >({
    resolver: zodResolver(UpdateBrowserConnectionSettingsRequest, {
      error: timeoutIssueMessage,
    }),
    mode: 'onChange',
    defaultValues: {
      idleTimeoutMinutes: connection.idleTimeoutMinutes,
      maxDurationMinutes: connection.maxDurationMinutes,
      stealthOnPublicSites: connection.stealthOnPublicSites,
    },
  });
  const [needsForce, setNeedsForce] = useState(false);
  const { mutate, isPending } = browserMutations.useUpdateSettings({ scope });
  const { mutate: disconnect, isPending: isDisconnecting } =
    browserMutations.useDisconnect({ scope });
  const providerInfo = providers.find(
    (info) => info.provider === connection.provider,
  );

  const handleSubmit = (request: UpdateBrowserConnectionSettingsRequest) => {
    form.clearErrors('root.serverError');
    mutate(request, {
      onSuccess: onDone,
      onError: (error) =>
        form.setError('root.serverError', {
          type: 'manual',
          message: browserUtils.errorMessage({
            key: api.serverErrorMessage(error),
          }),
        }),
    });
  };

  const handleDisconnect = () => {
    form.clearErrors('root.serverError');
    disconnect(
      { force: needsForce },
      {
        onSuccess: onDone,
        onError: (error) => {
          const key = api.serverErrorMessage(error);
          setNeedsForce(browserUtils.isSessionsStillRunning({ key }));
          form.setError('root.serverError', {
            type: 'manual',
            message: browserUtils.errorMessage({ key }),
          });
        },
      },
    );
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
        <p className="text-sm text-gray-11">
          {t('Connected to {provider}', {
            provider: providerName({ provider: connection.provider }),
          })}
        </p>
        <ProviderNotes notes={providerInfo?.dashboardNotes ?? []} />
        <TimeoutFields />
        <StealthField
          visible={scope === 'platform' && providerInfo?.stealth === true}
        />
        <ServerError />
        <DialogFooter className="sm:justify-between">
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              loading={isDisconnecting}
              onClick={handleDisconnect}
            >
              {needsForce ? t('Disconnect anyway') : t('Disconnect')}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={onReplaceKey}
              data-testid="browser-replace-key"
            >
              {t('Replace key')}
            </Button>
          </div>
          <Button type="submit" loading={isPending}>
            {t('Save')}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}

function TimeoutFields() {
  const form = useFormContext<TimeoutFormValues>();
  return (
    <div className="grid grid-cols-2 gap-3">
      <FormField
        control={form.control}
        name="idleTimeoutMinutes"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t('Idle timeout (minutes)')}</FormLabel>
            <FormControl>
              <Input
                type="number"
                min={BROWSER_IDLE_TIMEOUT_MINUTES.min}
                max={BROWSER_IDLE_TIMEOUT_MINUTES.max}
                name={field.name}
                ref={field.ref}
                onBlur={field.onBlur}
                value={numberInputValue({ value: field.value })}
                onChange={(event) => field.onChange(event.target.valueAsNumber)}
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name="maxDurationMinutes"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t('Max duration (minutes)')}</FormLabel>
            <FormControl>
              <Input
                type="number"
                min={BROWSER_MAX_DURATION_MINUTES.min}
                max={BROWSER_MAX_DURATION_MINUTES.max}
                name={field.name}
                ref={field.ref}
                onBlur={field.onBlur}
                value={numberInputValue({ value: field.value })}
                onChange={(event) => field.onChange(event.target.valueAsNumber)}
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  );
}

function StealthField({ visible }: { visible: boolean }) {
  const form = useFormContext<TimeoutFormValues>();
  if (!visible) return null;
  return (
    <FormField
      control={form.control}
      name="stealthOnPublicSites"
      render={({ field }) => (
        <FormItem className="flex items-center justify-between gap-3">
          <FormLabel>{t('Use stealth mode on public sites')}</FormLabel>
          <FormControl>
            <Switch
              checked={field.value === true}
              onCheckedChange={field.onChange}
            />
          </FormControl>
        </FormItem>
      )}
    />
  );
}

function ProviderNotes({ notes }: { notes: string[] }) {
  if (notes.length === 0) return null;
  return (
    <ul className="list-disc space-y-1 pl-5 text-xs text-gray-11">
      {notes.map((note) => (
        <li key={note}>{note}</li>
      ))}
    </ul>
  );
}

function ServerError() {
  const form = useFormContext<TimeoutFormValues>();
  const message = form.formState.errors.root?.serverError?.message;
  if (!message) return null;
  return <p className="text-sm text-danger-11">{message}</p>;
}

function connectDefaults({
  providers,
  connection,
}: {
  providers: BrowserProviderInfo[];
  connection: ChatBrowserConnection | null;
}): ConnectFormInput {
  const provider = connection?.provider ?? providers[0]?.provider;
  return {
    provider: provider ?? BrowserProvider.ANCHOR,
    apiKey: '',
    idleTimeoutMinutes:
      connection?.idleTimeoutMinutes ?? BROWSER_IDLE_TIMEOUT_MINUTES.default,
    maxDurationMinutes:
      connection?.maxDurationMinutes ?? BROWSER_MAX_DURATION_MINUTES.default,
    stealthOnPublicSites: connection?.stealthOnPublicSites ?? false,
  };
}

function providerName({
  provider,
}: {
  provider: BrowserProviderInfo['provider'];
}): string {
  return formatUtils.convertEnumToHumanReadable(provider);
}

function numberInputValue({ value }: { value: number }): number | '' {
  return Number.isNaN(value) ? '' : value;
}

function timeoutIssueMessage(issue: {
  code?: string;
  path?: PropertyKey[];
}): string | undefined {
  const isRangeIssue =
    issue.code === 'too_small' ||
    issue.code === 'too_big' ||
    issue.code === 'invalid_type';
  if (!isRangeIssue) return undefined;
  if (issue.path?.[0] === 'idleTimeoutMinutes') {
    return t('Idle timeout must be between {min} and {max} minutes', {
      min: BROWSER_IDLE_TIMEOUT_MINUTES.min,
      max: BROWSER_IDLE_TIMEOUT_MINUTES.max,
    });
  }
  if (issue.path?.[0] === 'maxDurationMinutes') {
    return t('Max duration must be between {min} and {max} minutes', {
      min: BROWSER_MAX_DURATION_MINUTES.min,
      max: BROWSER_MAX_DURATION_MINUTES.max,
    });
  }
  return undefined;
}

type ConnectFormInput = z.input<typeof ConnectBrowserProviderRequest>;

type TimeoutFormValues = {
  idleTimeoutMinutes: number;
  maxDurationMinutes: number;
  stealthOnPublicSites?: boolean | undefined;
};
