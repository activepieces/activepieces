import {
  ErrorCode,
  isNil,
  SAFE_STRING_PATTERN,
} from '@activepieces/core-utils';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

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
import { userHooks, userMutations } from '@/hooks/user-hooks';
import { api } from '@/lib/api';

export function NameEditor({ firstName, lastName, onDone }: NameEditorProps) {
  const queryClient = useQueryClient();
  const form = useForm<NameFormValues>({
    resolver: zodResolver(nameFormSchema()),
    defaultValues: { firstName, lastName },
    mode: 'onChange',
  });

  const updateMutation = userMutations.useUpdateMyName({
    onSuccess: async () => {
      await userHooks.invalidateCurrentUser(queryClient);
      onDone();
    },
  });

  const [newFirstName, newLastName] = form.watch(['firstName', 'lastName']);
  const nameChanged =
    newFirstName.trim() !== firstName || newLastName.trim() !== lastName;
  const serverError = saveErrorMessage(updateMutation.error);

  return (
    <Form {...form}>
      <form
        data-testid="account-name-editor"
        className="flex min-w-0 flex-1 flex-col gap-3"
        onSubmit={form.handleSubmit((values) => updateMutation.mutate(values))}
        onChange={() => {
          if (updateMutation.isError) {
            updateMutation.reset();
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !updateMutation.isPending) {
            event.preventDefault();
            onDone();
          }
        }}
      >
        <div className="flex flex-col gap-2 sm:flex-row">
          <FormField
            control={form.control}
            name="firstName"
            render={({ field }) => (
              <FormItem className="flex flex-1 flex-col gap-1.5">
                <FormLabel>{t('First name')}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    autoFocus
                    autoComplete="given-name"
                    disabled={updateMutation.isPending}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="lastName"
            render={({ field }) => (
              <FormItem className="flex flex-1 flex-col gap-1.5">
                <FormLabel>{t('Last name')}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    autoComplete="family-name"
                    disabled={updateMutation.isPending}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <div className="flex items-center gap-2">
          {serverError && (
            <p role="alert" className="flex-1 text-sm text-danger-11">
              {serverError}
            </p>
          )}
          <div className="ml-auto flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={updateMutation.isPending}
              onClick={onDone}
            >
              {t('Cancel')}
            </Button>
            <Button
              type="submit"
              size="sm"
              loading={updateMutation.isPending}
              disabled={!form.formState.isValid || !nameChanged}
            >
              {t('Save')}
            </Button>
          </div>
        </div>
      </form>
    </Form>
  );
}

function saveErrorMessage(error: Error | null): string | null {
  if (isNil(error)) {
    return null;
  }
  return api.isApError(error, ErrorCode.AUTHORIZATION)
    ? t('Your name is managed by your identity provider.')
    : t("Couldn't save your name. Try again.");
}

function nameFormSchema() {
  return z.object({
    firstName: z
      .string()
      .trim()
      .min(1, t('Enter your first name'))
      .max(100, t('Names can be at most 100 characters'))
      .regex(
        new RegExp(SAFE_STRING_PATTERN),
        t('Names can\'t include "." or "/"'),
      ),
    lastName: z
      .string()
      .trim()
      .min(1, t('Enter your last name'))
      .max(100, t('Names can be at most 100 characters'))
      .regex(
        new RegExp(SAFE_STRING_PATTERN),
        t('Names can\'t include "." or "/"'),
      ),
  });
}

type NameFormValues = z.infer<ReturnType<typeof nameFormSchema>>;

type NameEditorProps = {
  firstName: string;
  lastName: string;
  onDone: () => void;
};
