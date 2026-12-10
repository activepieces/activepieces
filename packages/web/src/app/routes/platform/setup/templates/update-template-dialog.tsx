import {
  FlowVersionTemplate,
  TemplateTag as TemplateTagType,
  Template,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { adminLayout } from '@/app/components/admin';
import { FailureAlert } from '@/components/custom/failure-alert';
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
import { Textarea } from '@/components/ui/textarea';
import { templatesApi } from '@/features/templates';
import { AdminControl, adminControl } from '@/lib/admin-control';

import { readTemplateFile } from './read-template-file';
import { templateErrors } from './template-errors';

const UpdateFlowTemplateSchema = z.object({
  displayName: z.string().min(1, t('Name is required')),
  summary: z.string(),
  description: z.string(),
  blogUrl: z.string(),
  template: z.unknown().optional(),
  tags: z.array(TemplateTagType).optional(),
  categories: z.array(z.string()).optional(),
});
type UpdateFlowTemplateSchema = z.infer<typeof UpdateFlowTemplateSchema>;

export const UpdateTemplateDialog = ({
  children,
  onDone,
  template,
  open: controlledOpen,
  onOpenChange,
}: {
  children?: React.ReactNode;
  onDone: () => void;
  template: Template;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) => {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = onOpenChange ?? setUncontrolledOpen;
  const [fileInputKey, setFileInputKey] = useState(0);
  const form = useForm<UpdateFlowTemplateSchema>({
    defaultValues: {
      displayName: template.name,
      summary: template.summary || '',
      blogUrl: template.blogUrl || '',
      description: template.description,
      tags: template.tags || [],
      categories: template.categories || [],
      template: undefined,
    },
    resolver: zodResolver(UpdateFlowTemplateSchema),
  });

  const { mutate, isPending } = useMutation({
    mutationKey: ['update-template', template.id],
    mutationFn: () => {
      const formValue = form.getValues();

      return templatesApi.update(template.id, {
        name: formValue.displayName,
        summary: formValue.summary,
        description: formValue.description,
        tags: formValue.tags,
        blogUrl: formValue.blogUrl,
        metadata: template.metadata,
        categories: formValue.categories || [],
        flows: formValue.template
          ? [
              {
                ...(formValue.template as FlowVersionTemplate),
                displayName: formValue.displayName,
                valid:
                  (formValue.template as FlowVersionTemplate).valid ?? true,
              },
            ]
          : undefined,
      });
    },
    onSuccess: () => {
      onDone();
      setOpen(false);
    },
    meta: {
      success: (_: unknown, template: Template) => ({
        verb: 'updated',
        name: template.name,
      }),
    },
    onError: (error) => {
      form.setError('root.serverError', {
        message: templateErrors.reason(error),
      });
    },
  });

  const onSubmit = () => {
    mutate();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(open) => {
        setOpen(open);
        if (!open) {
          form.reset();
        }
      }}
    >
      {children && <DialogTrigger asChild>{children}</DialogTrigger>}
      <DialogContent className={adminLayout.dialog.md}>
        <DialogHeader>
          <DialogTitle>{t('Update template')}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form className="grid space-y-4" onSubmit={(e) => e.preventDefault()}>
            <FormField
              name="displayName"
              render={({ field, fieldState }) => (
                <FormItem className="grid space-y-2">
                  <Label htmlFor="name" showRequiredIndicator>
                    {t('Name')}
                  </Label>
                  <Input
                    {...field}
                    required
                    id="name"
                    aria-invalid={!!fieldState.error}
                    placeholder={t('Template name')}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              name="summary"
              render={({ field }) => (
                <FormItem className="grid space-y-2">
                  <Label htmlFor="summary">{t('Summary')}</Label>
                  <Input
                    {...field}
                    id="summary"
                    placeholder={t('Template summary')}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              name="description"
              render={({ field }) => (
                <FormItem className="grid space-y-2">
                  <Label htmlFor="description">{t('Description')}</Label>

                  <Textarea
                    {...field}
                    required
                    id="description"
                    placeholder={t('Template description')}
                  />

                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              name="blogUrl"
              render={({ field }) => (
                <FormItem className="grid space-y-2">
                  <Label htmlFor="blogUrl">{t('Blog URL')}</Label>
                  <Input
                    {...field}
                    required
                    id="blogUrl"
                    placeholder={t('Template blog URL')}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              name="template"
              render={({ field, fieldState }) => (
                <FormItem className="grid space-y-2">
                  <Label htmlFor="template">{t('Template')}</Label>
                  <Input
                    key={fileInputKey}
                    type="file"
                    accept=".json"
                    onChange={(e) => {
                      readTemplateFile(e.currentTarget.files, {
                        onTemplate: (template) => {
                          form.clearErrors('template');
                          field.onChange(template);
                        },
                        onError: (message) => {
                          setFileInputKey((key) => key + 1);
                          form.resetField('template');
                          form.setError('template', { message });
                        },
                      });
                    }}
                    id="template"
                    aria-invalid={!!fieldState.error}
                    placeholder={t('Template')}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
            {form.formState.errors.root?.serverError && (
              <FailureAlert
                title={t("Couldn't update template")}
                reason={form.formState.errors.root.serverError.message}
              />
            )}
          </form>
        </Form>
        <DialogFooter>
          <Button
            variant={'outline'}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              setOpen(false);
            }}
          >
            {t('Cancel')}
          </Button>
          <Button
            {...adminControl(AdminControl.TEMPLATES_EDIT_SUBMIT)}
            disabled={isPending}
            loading={isPending}
            onClick={(e) => {
              form.handleSubmit(onSubmit)(e);
            }}
          >
            {t('Save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
