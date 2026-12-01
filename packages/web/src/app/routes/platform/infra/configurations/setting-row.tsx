import {
  DefaultProjectRole,
  PieceSyncMode,
  PlatformSettingView,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Info } from 'lucide-react';
import { Control, useWatch } from 'react-hook-form';

import { SettingsRow } from '@/app/components/admin';
import { Button } from '@/components/ui/button';
import { FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';

import { SettingsFormValues } from './settings-form';

export const SettingRow = ({
  view,
  title,
  description,
  tip,
  placeholder,
  control,
  onReset,
  disabled,
}: SettingRowProps) => {
  const current = useWatch({ control, name: view.key });
  const isResetStaged = current === null;
  return (
    <SettingsRow
      title={title}
      description={
        <div className="flex flex-col items-start gap-1">
          <span>{description}</span>
          {tip !== undefined && (
            <span className="flex items-start gap-1 text-xs text-gray-11">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>{tip}</span>
            </span>
          )}
          <SourceHint
            view={view}
            isResetStaged={isResetStaged}
            onReset={() => onReset(view)}
            disabled={disabled}
          />
        </div>
      }
    >
      <FormField
        control={control}
        name={view.key}
        render={({ field }) => (
          <FormItem className="flex flex-col items-end">
            {view.kind === 'BOOLEAN' ? (
              <Switch
                aria-label={title}
                data-testid={`setting-${view.key}`}
                checked={field.value === true}
                onCheckedChange={field.onChange}
                disabled={disabled}
              />
            ) : view.kind === 'PROJECT_ROLE' ||
              view.kind === 'PIECES_SYNC_MODE' ? (
              <Select
                value={typeof field.value === 'string' ? field.value : ''}
                onValueChange={field.onChange}
                disabled={disabled}
              >
                <SelectTrigger
                  aria-label={title}
                  data-testid={`setting-${view.key}`}
                  className="w-40"
                >
                  <SelectValue placeholder={t('Select')} />
                </SelectTrigger>
                <SelectContent>
                  {selectOptions(view.kind).map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                aria-label={title}
                data-testid={`setting-${view.key}`}
                name={field.name}
                ref={field.ref}
                onBlur={field.onBlur}
                type={
                  view.kind === 'SECRET'
                    ? 'password'
                    : view.kind === 'NUMBER'
                    ? 'number'
                    : 'text'
                }
                autoComplete={view.kind === 'SECRET' ? 'new-password' : 'off'}
                min={view.kind === 'NUMBER' ? 1 : undefined}
                className={view.kind === 'NUMBER' ? 'w-28' : 'w-56'}
                placeholder={
                  view.kind === 'SECRET'
                    ? view.isSet
                      ? t('Set')
                      : t('Not set')
                    : placeholder
                }
                value={typeof field.value === 'string' ? field.value : ''}
                onChange={(e) => field.onChange(e.target.value)}
                disabled={disabled}
              />
            )}
            <FormMessage />
          </FormItem>
        )}
      />
    </SettingsRow>
  );
};

function selectOptions(
  kind: PlatformSettingView['kind'],
): { value: string; label: string }[] {
  if (kind === 'PIECES_SYNC_MODE') {
    return [
      { value: PieceSyncMode.OFFICIAL_AUTO, label: t('Automatic') },
      { value: PieceSyncMode.NONE, label: t('Off') },
    ];
  }
  return Object.values(DefaultProjectRole).map((role) => ({
    value: role,
    label: role,
  }));
}

const SourceHint = ({
  view,
  isResetStaged,
  onReset,
  disabled,
}: SourceHintProps) => {
  if (isResetStaged) {
    return (
      <span className="text-xs text-gray-11">
        {t(
          'Will fall back to the environment variable or default after you save.',
        )}
      </span>
    );
  }
  if (view.source === 'ENV') {
    return null;
  }
  if (view.source === 'SAVED') {
    return (
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-auto p-0 text-xs"
        onClick={onReset}
        disabled={disabled}
      >
        {t('Reset')}
      </Button>
    );
  }
  return <span className="text-xs text-gray-11">{t('Default')}</span>;
};

type SettingRowProps = {
  view: PlatformSettingView;
  title: string;
  description: string;
  tip?: string;
  placeholder?: string;
  control: Control<SettingsFormValues>;
  onReset: (view: PlatformSettingView) => void;
  disabled: boolean;
};

type SourceHintProps = {
  view: PlatformSettingView;
  isResetStaged: boolean;
  onReset: () => void;
  disabled: boolean;
};
