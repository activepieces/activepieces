import {
  SECRET_MANAGER_PROVIDERS_METADATA,
  SecretManagerFieldsSeparator,
} from '@activepieces/shared';
import { t } from 'i18next';
import * as React from 'react';
import { createContext, useContext, useEffect, useRef, useState } from 'react';

import { LogoPlate } from '@/components/custom/logo-plate';
import { Button } from '@/components/ui/button';
import { FormError, useFormField } from '@/components/ui/form';
import { Input, InputProps } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { secretManagersHooks } from '@/features/secret-managers';
import { platformHooks } from '@/hooks/platform-hooks';
import { cn } from '@/lib/utils';

const SecretManagerFormContext = createContext<SecretManagerFormState | null>(
  null,
);

function useSecretManagers() {
  const { platform } = platformHooks.useCurrentPlatform();
  const { data: managers } =
    secretManagersHooks.useListSecretManagerConnections({
      connectedOnly: true,
    });
  const available =
    platform.plan.secretManagersEnabled && (managers?.length ?? 0) > 0;
  return { available, managers: managers ?? [] };
}

function providerOf(
  managers: ReturnType<typeof useSecretManagers>['managers'],
  managerId: string | undefined,
) {
  const manager = managers.find((candidate) => candidate.id === managerId);
  const provider = SECRET_MANAGER_PROVIDERS_METADATA.find(
    (candidate) => candidate.id === manager?.providerId,
  );
  return { manager, provider };
}

function SecretManagerProvider({
  children,
  state,
}: {
  children: React.ReactNode;
  state: SecretManagerFormState;
}) {
  return (
    <SecretManagerFormContext.Provider value={state}>
      {children}
    </SecretManagerFormContext.Provider>
  );
}

function SecretManagerFormControl({
  state,
  onChange,
  error,
}: {
  state: SecretManagerFormState;
  onChange: (state: SecretManagerFormState) => void;
  error?: string;
}) {
  const { available, managers } = useSecretManagers();
  if (!available) {
    return null;
  }
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-gray-2 p-3">
      <div className="flex items-center gap-2">
        <Switch
          id="use-secret-manager"
          checked={state.enabled}
          onCheckedChange={(enabled) =>
            onChange({
              enabled,
              managerId:
                state.managerId ??
                (managers.length === 1 ? managers[0].id : undefined),
            })
          }
        />
        <Label htmlFor="use-secret-manager" className="cursor-pointer">
          {t('Get values from a secret manager')}
        </Label>
      </div>
      {state.enabled && (
        <div className="flex flex-col gap-1">
          <ManagerSelect
            managers={managers}
            value={state.managerId}
            onChange={(managerId) => onChange({ ...state, managerId })}
          />
          {error && !state.managerId && (
            <p role="alert" className="text-xs text-danger-11">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function ManagerSelect({
  managers,
  value,
  onChange,
}: {
  managers: ReturnType<typeof useSecretManagers>['managers'];
  value: string | undefined;
  onChange: (managerId: string) => void;
}) {
  const { manager, provider } = providerOf(managers, value);
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        className="w-full sm:w-72"
        aria-label={t('Secret manager')}
      >
        {manager ? (
          <div className="flex items-center gap-2 min-w-0">
            {provider?.logo && (
              <LogoPlate src={provider.logo} alt="" size="xxs" />
            )}
            <span className="truncate">{manager.name}</span>
          </div>
        ) : (
          <SelectValue placeholder={t('Choose a secret manager')} />
        )}
      </SelectTrigger>
      <SelectContent>
        {managers.map((candidate) => {
          const candidateProvider = SECRET_MANAGER_PROVIDERS_METADATA.find(
            (p) => p.id === candidate.providerId,
          );
          return (
            <SelectItem key={candidate.id} value={candidate.id}>
              <div className="flex items-center gap-2">
                {candidateProvider?.logo && (
                  <LogoPlate src={candidateProvider.logo} alt="" size="xxs" />
                )}
                <span>{candidate.name}</span>
              </div>
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}

const SecretInput = React.forwardRef<HTMLInputElement, SecretInputProps>(
  ({ className, value, onChange, ...restProps }, ref) => {
    const { onBlur, name, disabled, type, ...otherProps } = restProps;
    const formState = useContext(SecretManagerFormContext);
    const inForm = formState !== null;
    const { available, managers } = useSecretManagers();

    const [fieldManagerId, setFieldManagerId] = useState<string | undefined>(
      undefined,
    );
    const managerId = inForm ? formState.managerId : fieldManagerId;
    const managerOn = inForm ? formState.enabled : available;
    const [vault, setVault] = useState(false);
    const [paths, setPaths] = useState<Record<string, string>>({});
    const { manager, provider } = providerOf(managers, managerId);
    const params = provider?.secretParams ?? [];

    const buildValue = (
      id: string | undefined,
      values: Record<string, string>,
    ) => {
      const { provider: idProvider } = providerOf(managers, id);
      const parts = [
        id,
        ...(idProvider?.secretParams ?? []).map((p) => values[p.name] ?? ''),
      ].join(SecretManagerFieldsSeparator);
      return `{{${parts}}}`;
    };

    // Switching modes keeps what the user already typed in the other mode.
    const typedValue = useRef('');
    const switchToVault = (id: string | undefined) => {
      typedValue.current = value ?? '';
      setVault(true);
      onChange?.(buildValue(id, paths));
    };
    const switchToTyped = () => {
      setVault(false);
      onChange?.(typedValue.current);
    };

    const previous = useRef<SecretManagerFormState | null>(null);
    useEffect(() => {
      if (!inForm) {
        return;
      }
      const before = previous.current;
      previous.current = formState;
      if (before === null) {
        return;
      }
      if (formState.enabled && !before.enabled && type === 'password') {
        switchToVault(formState.managerId);
      } else if (!formState.enabled && before.enabled && vault) {
        switchToTyped();
      } else if (
        formState.enabled &&
        vault &&
        formState.managerId !== before.managerId
      ) {
        onChange?.(buildValue(formState.managerId, paths));
      }
    }, [formState?.enabled, formState?.managerId]);

    if (vault && managerOn) {
      return (
        <div className={cn('flex flex-col gap-2', className)}>
          {!inForm && (
            <ManagerSelect
              managers={managers}
              value={fieldManagerId}
              onChange={(id) => {
                setFieldManagerId(id);
                setPaths({});
                onChange?.(buildValue(id, {}));
              }}
            />
          )}
          {params.map((param) => {
            const id = `${name ?? 'secret'}-${param.name}`;
            return (
              <div key={param.name} className="flex flex-col gap-1">
                <Label
                  htmlFor={id}
                  className="text-xs font-normal text-gray-11"
                >
                  {t('{param} in {manager}', {
                    param: param.displayName,
                    manager: manager?.name ?? '',
                  })}
                </Label>
                <Input
                  id={id}
                  placeholder={param.placeholder}
                  value={paths[param.name] ?? ''}
                  onChange={(e) => {
                    const next = { ...paths, [param.name]: e.target.value };
                    setPaths(next);
                    onChange?.(buildValue(managerId, next));
                  }}
                  disabled={disabled}
                  type="text"
                />
              </div>
            );
          })}
          <SecretModeLink onClick={switchToTyped} disabled={disabled}>
            {t('Type the value instead')}
          </SecretModeLink>
        </div>
      );
    }

    return (
      <div className={cn('flex flex-col gap-1', className)}>
        <Input
          {...otherProps}
          ref={ref}
          name={name}
          type={type}
          onBlur={onBlur}
          disabled={disabled}
          value={value || ''}
          onChange={(e) => onChange?.(e.target.value)}
        />
        {managerOn && (
          <SecretModeLink
            onClick={() => switchToVault(managerId)}
            disabled={disabled}
          >
            {inForm
              ? t('Get from the secret manager')
              : t('Use secret manager')}
          </SecretModeLink>
        )}
      </div>
    );
  },
);

SecretInput.displayName = 'SecretInput';

function SecretModeLink({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="link"
      size="sm"
      className="h-auto self-start p-0 text-xs"
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </Button>
  );
}

/** Names the empty field; the schema's own message ("Required") doesn't. */
function RequiredFieldError({ label }: { label: string }) {
  const { error, formMessageId } = useFormField();
  if (!error) {
    return null;
  }
  return (
    <FormError formMessageId={formMessageId} role="alert">
      {t('{field} is required', { field: label })}
    </FormError>
  );
}

export {
  RequiredFieldError,
  SecretInput,
  SecretManagerFormControl,
  SecretManagerProvider,
  type SecretInputProps,
  type SecretManagerFormState,
};

type SecretInputProps = Omit<InputProps, 'value' | 'onChange'> & {
  value?: string;
  onChange?: (value: string) => void;
};

type SecretManagerFormState = {
  enabled: boolean;
  managerId: string | undefined;
};
