import { ErrorCode } from '@activepieces/core-utils';
import {
  ConnectSecretManagerRequest,
  ConnectSecretManagerRequestSchema,
  SECRET_MANAGER_PROVIDERS_METADATA,
  SecretManagerConnectionScope,
  SecretManagerConnectionWithStatus,
  SecretManagerProviderMetaData,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { t } from 'i18next';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { adminLayout } from '@/app/components/admin';
import { FailureAlert } from '@/components/custom/failure-alert';
import { LogoPlate } from '@/components/custom/logo-plate';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Form, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { internalErrorMessage } from '@/components/ui/sonner';
import { ProjectSelector } from '@/features/connections';
import { secretManagersHooks } from '@/features/secret-managers';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { api } from '@/lib/api';
import { apiErrors } from '@/lib/api-errors';

import { secretManagersUtils } from './util';

const AddEditSecretManagerConnectionDialog = ({
  children,
  connection,
  open: controlledOpen,
  onOpenChange,
}: AddEditSecretManagerConnectionDialogProps) => {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = onOpenChange ?? setUncontrolledOpen;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {children && <DialogTrigger asChild>{children}</DialogTrigger>}
      <DialogContent className={adminLayout.dialog.md}>
        <DialogHeader>
          <DialogTitle>
            {connection
              ? t('Edit {name}', { name: connection.name })
              : t('Connect a secret manager')}
          </DialogTitle>
        </DialogHeader>
        <AddEditSecretManagerForm
          key={open ? 'open' : 'closed'}
          connection={connection}
          setOpen={setOpen}
        />
      </DialogContent>
    </Dialog>
  );
};

export default AddEditSecretManagerConnectionDialog;

const AddEditSecretManagerForm = ({
  connection,
  setOpen,
}: {
  connection?: SecretManagerConnectionWithStatus;
  setOpen: (open: boolean) => void;
}) => {
  const isEdit = !!connection;

  const form = useForm<ConnectSecretManagerRequest>({
    resolver: zodResolver(ConnectSecretManagerRequestSchema),
    mode: 'onChange',
    defaultValues: secretManagersUtils.getDefaultValues(connection),
  });

  const watchedProviderId = form.watch('providerId');
  const watchedScope = form.watch('scope');
  const selectedProvider: SecretManagerProviderMetaData | undefined =
    SECRET_MANAGER_PROVIDERS_METADATA.find((p) => p.id === watchedProviderId);

  const { mutate: createConnection, isPending: isCreating } =
    secretManagersHooks.useCreateSecretManagerConnection({
      onSuccess: () => setOpen(false),
      onError: (error) => handleMutationError(error, form),
    });

  const { mutate: updateConnection, isPending: isUpdating } =
    secretManagersHooks.useUpdateSecretManagerConnection({
      onSuccess: () => setOpen(false),
      onError: (error) => handleMutationError(error, form),
    });

  const isPending = isCreating || isUpdating;

  const handleSubmit = (values: ConnectSecretManagerRequest) => {
    form.clearErrors('root.serverError');
    if (isEdit && connection) {
      updateConnection({ id: connection.id, config: values });
    } else {
      createConnection(values);
    }
  };

  return (
    <Form {...form}>
      <form
        className="grid space-y-4"
        onSubmit={form.handleSubmit(handleSubmit)}
      >
        <div className="grid space-y-3">
          {!isEdit && (
            <FormField
              name="providerId"
              render={({ field }) => (
                <FormItem className="space-y-2">
                  <Label htmlFor="provider-select" showRequiredIndicator>
                    {t('Provider')}
                  </Label>
                  <Select
                    value={field.value ?? ''}
                    onValueChange={(val) => {
                      const provider = SECRET_MANAGER_PROVIDERS_METADATA.find(
                        (p) => p.id === val,
                      );
                      field.onChange(val);
                      if (provider) {
                        form.setValue(
                          'config',
                          secretManagersUtils.getEmptySecretManagerConfig(
                            provider.id,
                          ),
                        );
                      }
                    }}
                  >
                    <SelectTrigger id="provider-select">
                      <SelectValue placeholder={t('Select a provider')} />
                    </SelectTrigger>
                    <SelectContent>
                      {SECRET_MANAGER_PROVIDERS_METADATA.map((provider) => (
                        <SelectItem key={provider.id} value={provider.id}>
                          <div className="flex items-center gap-2">
                            <LogoPlate
                              src={provider.logo}
                              alt={provider.name}
                              size="xxs"
                            />
                            <span>{provider.name}</span>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}

          <FormField
            name="name"
            render={({ field }) => (
              <FormItem className="space-y-2">
                <Label htmlFor="connection-name" showRequiredIndicator>
                  {t('Name')}
                </Label>
                <Input
                  {...field}
                  id="connection-name"
                  placeholder={t('e.g. Production HashiCorp')}
                />
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            name="scope"
            render={({ field }) => (
              <FormItem className="space-y-2">
                <Label htmlFor="connection-scope" showRequiredIndicator>
                  {t('Scope')}
                </Label>
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="connection-scope">
                    <SelectValue placeholder={t('Select scope')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={SecretManagerConnectionScope.PLATFORM}>
                      {t('Organization')}
                    </SelectItem>
                    <SelectItem value={SecretManagerConnectionScope.PROJECT}>
                      {t('Project')}
                    </SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          {watchedScope === SecretManagerConnectionScope.PROJECT && (
            <ProjectSelector control={form.control} name="projectIds" />
          )}

          {selectedProvider &&
            Object.entries(selectedProvider.fields).map(([fieldId, field]) => (
              <FormField
                key={fieldId}
                name={`config.${fieldId}`}
                render={({ field: formField }) => (
                  <FormItem className="space-y-2">
                    <Label
                      htmlFor={fieldId}
                      showRequiredIndicator={!field.optional}
                    >
                      {field.displayName}
                    </Label>
                    <div className="flex gap-2 items-center justify-center">
                      <Input
                        {...formField}
                        id={fieldId}
                        placeholder={field.placeholder}
                        type={field.type}
                        value={formField.value}
                      />
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ))}
        </div>
        {form.formState.errors.root?.serverError && (
          <FailureAlert
            title={
              selectedProvider
                ? t("Couldn't connect to {name}", {
                    name: selectedProvider.name,
                  })
                : t("Couldn't connect to the secret manager")
            }
            reason={form.formState.errors.root.serverError.message}
          />
        )}

        <DialogFooter className="mt-1">
          <Button
            variant="outline"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              setOpen(false);
            }}
          >
            {t('Cancel')}
          </Button>
          <Button
            loading={isPending}
            type="submit"
            {...adminControl(AdminControl.SECRET_MANAGERS_CONNECTION_SUBMIT)}
          >
            {t('Save')}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function handleMutationError(
  error: Error,
  form: ReturnType<typeof useForm<any>>,
): void {
  const reason = api.isApError(
    error,
    ErrorCode.SECRET_MANAGER_CONNECTION_FAILED,
  )
    ? asSentence(api.serverErrorMessage(error))
    : apiErrors.userFacingMessage(error, '');
  form.setError('root.serverError', {
    type: 'manual',
    message: reason || internalErrorMessage(),
  });
}

function asSentence(text: string | undefined): string {
  if (!text) {
    return '';
  }
  const trimmed = text.trim();
  const capitalized = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return /[.!?]$/.test(capitalized) ? capitalized : `${capitalized}.`;
}

type AddEditSecretManagerConnectionDialogProps = {
  connection?: SecretManagerConnectionWithStatus;
  children?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};
