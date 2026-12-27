import {
  AGENT_BROWSER_LIMITS,
  AgentBrowserApproval,
  AgentBrowserConfig,
  agentBrowserUtils,
  AgentConfig,
  BROWSER_IDLE_TIMEOUT_MINUTES,
  BROWSER_MAX_DURATION_MINUTES,
} from '@activepieces/shared';
import { t } from 'i18next';
import { useState } from 'react';
import { useFormContext } from 'react-hook-form';
import { z } from 'zod';

import {
  FormControl,
  FormError,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  useFormField,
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
import { Textarea } from '@/components/ui/textarea';

export function AgentBrowserSettings({ label }: { label: React.ReactNode }) {
  const form = useFormContext<BrowserFormValues>();
  const browser = form.watch('draft.browser');
  const enabled =
    typeof browser === 'object' ? browser.enabled === true : browser === true;
  const handOffAllowed =
    typeof browser === 'object' ? browser.handOff?.allowed !== false : true;

  return (
    <div className="flex flex-col gap-4">
      <FormField
        control={form.control}
        name="draft.browser"
        render={() => (
          <FormItem className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              {label}
              <p className="text-xs text-gray-11">
                {t(
                  'Let this agent open a live browser in chat. You can watch it, approve actions and take over.',
                )}
              </p>
            </div>
            <FormControl>
              <Switch
                aria-label={t('Browser')}
                checked={enabled}
                onCheckedChange={(checked) =>
                  form.setValue(
                    'draft.browser',
                    toggled({ browser, enabled: checked }),
                    { shouldDirty: true, shouldValidate: true },
                  )
                }
              />
            </FormControl>
          </FormItem>
        )}
      />
      {enabled && typeof browser === 'object' && (
        <div className="flex flex-col gap-4 border-l-2 border-gray-6 pl-4">
          <FormField
            control={form.control}
            name="draft.browser.allowedSites"
            render={({ field, fieldState }) => (
              <FormItem>
                <FormLabel>{t('Allowed sites')}</FormLabel>
                <FormControl>
                  <AllowedSitesInput
                    value={field.value ?? []}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                  />
                </FormControl>
                <p className="text-xs text-gray-11">
                  {t(
                    'One host name per line, such as portal.example.com. Subdomains are included. Leave empty to allow any site.',
                  )}
                </p>
                <FormMessage />
                <SiteLineError error={fieldState.error} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="draft.browser.approval"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Ask for approval')}</FormLabel>
                <Select
                  value={field.value ?? AgentBrowserApproval.BEFORE_SUBMIT}
                  onValueChange={field.onChange}
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value={AgentBrowserApproval.BEFORE_SUBMIT}>
                      {t('Before submitting a form')}
                    </SelectItem>
                    <SelectItem value={AgentBrowserApproval.EVERY_ACTION}>
                      {t('Before every action')}
                    </SelectItem>
                    <SelectItem value={AgentBrowserApproval.NEVER}>
                      {t('Never')}
                    </SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <div className="grid grid-cols-2 gap-3">
            <FormField
              control={form.control}
              name="draft.browser.handOff.allowed"
              render={({ field }) => (
                <FormItem className="flex items-center justify-between gap-3">
                  <FormLabel>{t('Let people take over')}</FormLabel>
                  <FormControl>
                    <Switch
                      checked={field.value !== false}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="draft.browser.handOff.waitMinutes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Take-over wait (minutes)')}</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      min={AGENT_BROWSER_LIMITS.handOffWaitMinutes.min}
                      max={AGENT_BROWSER_LIMITS.handOffWaitMinutes.max}
                      disabled={!handOffAllowed}
                      name={field.name}
                      ref={field.ref}
                      onBlur={field.onBlur}
                      value={numberInputValue({ value: field.value ?? null })}
                      onChange={(event) =>
                        field.onChange(event.target.valueAsNumber)
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <FormField
            control={form.control}
            name="draft.browser.startUrl"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Start page')}</FormLabel>
                <FormControl>
                  <Input
                    type="url"
                    placeholder="https://portal.example.com/login"
                    name={field.name}
                    ref={field.ref}
                    onBlur={field.onBlur}
                    value={field.value ?? ''}
                    onChange={(event) =>
                      field.onChange(
                        event.target.value.length === 0
                          ? null
                          : event.target.value,
                      )
                    }
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <div className="grid grid-cols-2 gap-3">
            <FormField
              control={form.control}
              name="draft.browser.idleTimeoutMinutes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Idle timeout (minutes)')}</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      min={BROWSER_IDLE_TIMEOUT_MINUTES.min}
                      max={BROWSER_IDLE_TIMEOUT_MINUTES.max}
                      placeholder={t("Browser key's setting")}
                      name={field.name}
                      ref={field.ref}
                      onBlur={field.onBlur}
                      value={numberInputValue({ value: field.value ?? null })}
                      onChange={(event) =>
                        field.onChange(nullableNumber({ event }))
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="draft.browser.maxDurationMinutes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Max duration (minutes)')}</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      min={BROWSER_MAX_DURATION_MINUTES.min}
                      max={BROWSER_MAX_DURATION_MINUTES.max}
                      placeholder={t("Browser key's setting")}
                      name={field.name}
                      ref={field.ref}
                      onBlur={field.onBlur}
                      value={numberInputValue({ value: field.value ?? null })}
                      onChange={(event) =>
                        field.onChange(nullableNumber({ event }))
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function AllowedSitesInput({
  value,
  onChange,
  onBlur,
}: {
  value: string[];
  onChange: (sites: string[]) => void;
  onBlur: () => void;
}) {
  const [text, setText] = useState(value.join('\n'));
  if (sitesOf({ text }).join('\n') !== value.join('\n')) {
    setText(value.join('\n'));
  }
  return (
    <Textarea
      rows={3}
      placeholder="portal.example.com"
      value={text}
      onBlur={onBlur}
      onChange={(event) => {
        setText(event.target.value);
        onChange(sitesOf({ text: event.target.value }));
      }}
    />
  );
}

function SiteLineError({ error }: { error: unknown }) {
  const { formMessageId } = useFormField();
  const lines: unknown[] = Array.isArray(error) ? error : [];
  const message = lines.map((line) => messageOf({ error: line })).find(Boolean);
  return message ? (
    <FormError formMessageId={formMessageId}>{t(message)}</FormError>
  ) : null;
}

function messageOf({ error }: { error: unknown }): string | null {
  return typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
    ? error.message
    : null;
}

function sitesOf({ text }: { text: string }): string[] {
  return text
    .split('\n')
    .map((site) => site.trim())
    .filter((site) => site.length > 0);
}

function toggled({
  browser,
  enabled,
}: {
  browser: BrowserFormValues['draft']['browser'];
  enabled: boolean;
}): BrowserFormValues['draft']['browser'] {
  const kept = AgentBrowserConfig.safeParse(
    typeof browser === 'object' ? { ...browser, enabled } : { enabled },
  );
  return kept.success
    ? kept.data
    : { ...agentBrowserUtils.toConfig(undefined), enabled };
}

function numberInputValue({ value }: { value: number | null }): number | '' {
  return value === null || Number.isNaN(value) ? '' : value;
}

function nullableNumber({
  event,
}: {
  event: React.ChangeEvent<HTMLInputElement>;
}): number | null {
  return event.target.value.length === 0 ? null : event.target.valueAsNumber;
}

type BrowserFormValues = { draft: z.input<typeof AgentConfig> };
