import { ErrorCode } from '@activepieces/core-utils';
import {
  formErrors,
  VARIABLE_NAME_REGEX,
  VariableWithoutSensitiveData,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';

import { MaskedInput } from '@/components/custom/masked-input';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormDescription,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { internalErrorToast } from '@/components/ui/sonner';
import { variablesApi } from '@/features/variables/api/variables';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

const FormSchema = z.object({
  name: z
    .string()
    .min(1, formErrors.required)
    .regex(VARIABLE_NAME_REGEX, 'invalidVariableName'),
  value: z.string().optional(),
});

type FormValues = z.infer<typeof FormSchema>;

type VariableDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existing?: VariableWithoutSensitiveData;
  onSaved?: (variable: VariableWithoutSensitiveData) => void;
};

type VariableFormProps = {
  existing?: VariableWithoutSensitiveData;
  onOpenChange: (open: boolean) => void;
  onSaved?: (variable: VariableWithoutSensitiveData) => void;
};

export function VariableDialog(props: VariableDialogProps) {
  const { open, onOpenChange, existing, onSaved } = props;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-2rem)] sm:max-w-[600px]">
        <VariableForm
          key={open ? `${existing?.id ?? 'new'}-open` : 'closed'}
          existing={existing}
          onOpenChange={onOpenChange}
          onSaved={onSaved}
        />
      </DialogContent>
    </Dialog>
  );
}

function VariableForm(props: VariableFormProps) {
  const { existing, onOpenChange, onSaved } = props;
  const isEdit = !!existing;
  const projectId = authenticationSession.getProjectId();

  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    mode: 'onChange',
    defaultValues: {
      name: existing?.name ?? '',
      value: '',
    },
  });

  const { mutate: save, isPending } = useMutation({
    mutationFn: async (values: FormValues) => {
      if (!projectId) {
        throw new Error('No project');
      }
      if (existing) {
        return variablesApi.update(existing.id, { value: values.value });
      }
      return variablesApi.create({
        projectId,
        name: values.name,
        value: values.value ?? '',
      });
    },
    onSuccess: (variable) => {
      toast.success(isEdit ? t('Variable updated') : t('Variable created'));
      onSaved?.(variable);
      onOpenChange(false);
    },
    onError: (error) => {
      if (api.isApError(error, ErrorCode.VALIDATION)) {
        form.setError('name', {
          type: 'manual',
          message: 'Variable name already used',
        });
        return;
      }
      internalErrorToast();
    },
  });

  const handleSubmit = (values: FormValues) => {
    if (!values.value) {
      form.setError('value', { type: 'manual', message: formErrors.required });
      return;
    }
    save(values);
  };

  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit(handleSubmit)}
      >
        <DialogHeader className="mb-0">
          <DialogTitle>
            {isEdit
              ? t('Rotate value of {name}', { name: existing?.name ?? '' })
              : t('Create variable')}
          </DialogTitle>
        </DialogHeader>
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem className="flex flex-col gap-2">
              <FormLabel>{t('Name')}</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  readOnly={isEdit}
                  className="font-mono"
                  placeholder="STRIPE_PROD"
                  autoComplete="off"
                />
              </FormControl>
              <FormDescription>
                <ReferenceHint
                  reference={`{{variables['${field.value || 'NAME'}']}}`}
                />
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="value"
          render={({ field }) => (
            <FormItem className="flex flex-col gap-2">
              <FormLabel>{isEdit ? t('New value') : t('Value')}</FormLabel>
              <FormControl>
                <MaskedInput {...field} autoFocus={isEdit} />
              </FormControl>
              <FormDescription>
                {t("You can't view the value again after saving.")}
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <DialogFooter className="mt-0">
          <DialogClose asChild>
            <Button type="button" variant="outline">
              {t('Cancel')}
            </Button>
          </DialogClose>
          <Button type="submit" loading={isPending}>
            {isEdit ? t('Save new value') : t('Create variable')}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}

function ReferenceHint({ reference }: { reference: string }) {
  const [before, after] = t('Use it in a step as {reference}', {
    reference: '\u0000',
  }).split('\u0000');
  return (
    <>
      {before}
      <code className="font-mono">{reference}</code>
      {after}
    </>
  );
}
