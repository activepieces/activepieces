import { zodResolver } from '@hookform/resolvers/zod';
import { t } from 'i18next';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Form, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { alertMutations } from '@/features/alerts';
import { formatUtils } from '@/lib/format-utils';

export const AddAlertEmailForm = () => {
  const form = useForm<FormSchema>({
    resolver: zodResolver(FormSchema),
    defaultValues: { email: '' },
    mode: 'onChange',
  });

  const { mutate, isPending } = alertMutations.useCreateAlert({
    form,
    onSuccess: () => form.reset({ email: '' }),
  });

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit((data) => mutate(data))}>
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <Input
                  {...field}
                  id="alert-email"
                  data-testid="alert-email-input"
                  aria-label={t('Email')}
                  type="text"
                  placeholder="name@company.com"
                />
                <Button
                  type="submit"
                  data-testid="alert-email-add"
                  variant="outline"
                  loading={isPending}
                >
                  <Plus className="size-4" />
                  <span>{t('Add email')}</span>
                </Button>
              </div>
              <FormMessage data-testid="alert-email-error" />
            </FormItem>
          )}
        />
        {form?.formState?.errors?.root?.serverError && (
          <FormMessage className="mt-1">
            {form.formState.errors.root.serverError.message}
          </FormMessage>
        )}
      </form>
    </Form>
  );
};

const FormSchema = z.object({
  email: z
    .string()
    .regex(formatUtils.emailRegex, t('Please enter a valid email address')),
});

type FormSchema = z.infer<typeof FormSchema>;
