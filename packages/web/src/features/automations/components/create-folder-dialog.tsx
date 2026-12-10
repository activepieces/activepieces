import { FolderDto } from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { HttpStatusCode } from 'axios';
import { t } from 'i18next';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import {
  Dialog,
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
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { foldersApi } from '@/features/folders/api/folders-api';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

export const CreateFolderDialog = ({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (folder: FolderDto) => void;
}) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>{t('Create folder')}</DialogTitle>
        </DialogHeader>
        <CreateFolderForm
          key={open ? 'open' : 'closed'}
          onOpenChange={onOpenChange}
          onCreated={onCreated}
        />
      </DialogContent>
    </Dialog>
  );
};

function CreateFolderForm({
  onOpenChange,
  onCreated,
}: {
  onOpenChange: (open: boolean) => void;
  onCreated: (folder: FolderDto) => void;
}) {
  const form = useForm<CreateFolderFormSchema>({
    resolver: zodResolver(CreateFolderFormSchema),
    defaultValues: { displayName: '' },
  });

  const { mutate, isPending } = useMutation<
    FolderDto,
    Error,
    CreateFolderFormSchema
  >({
    mutationFn: (data) =>
      foldersApi.create({
        displayName: data.displayName.trim(),
        projectId: authenticationSession.getProjectId()!,
      }),
    onSuccess: (folder) => {
      onOpenChange(false);
      onCreated(folder);
    },
    onError: (error) => {
      form.setError('root.serverError', {
        message:
          api.isError(error) &&
          error.response?.status === HttpStatusCode.Conflict
            ? t('A folder with this name already exists. Choose another name.')
            : t("Couldn't create the folder. Try again."),
      });
    },
    meta: {
      inlineError: true,
      success: ({ displayName }: CreateFolderFormSchema) => ({
        verb: 'created',
        name: displayName.trim(),
      }),
    },
  });

  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit((data) => {
          form.clearErrors('root.serverError');
          mutate(data);
        })}
      >
        <FormField
          control={form.control}
          name="displayName"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Name')}</FormLabel>
              <FormControl>
                <Input {...field} autoFocus />
              </FormControl>
              <FormMessage data-testid="create-folder-name-error" />
            </FormItem>
          )}
        />
        {form.formState.errors.root?.serverError && (
          <FormMessage>
            {form.formState.errors.root.serverError.message}
          </FormMessage>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            type="button"
          >
            {t('Cancel')}
          </Button>
          <Button type="submit" loading={isPending}>
            {t('Create folder')}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}

const CreateFolderFormSchema = z.object({
  displayName: z
    .string()
    .regex(/.*\S.*/, 'Please enter folder name'),
});

type CreateFolderFormSchema = z.infer<typeof CreateFolderFormSchema>;
