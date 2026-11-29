import {
  CreatePieceSetRequestBody,
  PieceSelectionMode,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { t } from 'i18next';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';

import { adminLayout } from '@/app/components/admin';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { pieceSetMutations } from '@/features/piece-sets';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';

export const CreatePieceSetDialog = () => {
  const { platform } = platformHooks.useCurrentPlatform();
  const isEnabled = platform.plan.managePiecesEnabled;
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          {...adminControl(AdminControl.PIECE_SETS_CREATE_OPEN)}
          disabled={!isEnabled}
        >
          <Plus />
          {t('Add set')}
        </Button>
      </DialogTrigger>
      <DialogContent className={adminLayout.dialog.sm}>
        <DialogHeader>
          <DialogTitle>{t('Add a set')}</DialogTitle>
          <DialogDescription>
            {t("Next, pick the set's pieces and projects.")}
          </DialogDescription>
        </DialogHeader>
        <CreatePieceSetForm
          key={open ? 'open' : 'closed'}
          onOpenChange={setOpen}
        />
      </DialogContent>
    </Dialog>
  );
};

const CreatePieceSetForm = ({
  onOpenChange,
}: {
  onOpenChange: (open: boolean) => void;
}) => {
  const navigate = useNavigate();
  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: defaultFormValues(),
    mode: 'onChange',
  });

  const { mutate: createSet, isPending } =
    pieceSetMutations.useCreatePieceSet();

  const handleSubmit = (data: FormValues) => {
    createSet(
      {
        ...data,
        pieces: { mode: PieceSelectionMode.EXCLUDE_ALL, exceptions: [] },
      },
      {
        onSuccess: (pieceSet) => {
          onOpenChange(false);
          navigate(`/platform/pieces/piece-sets/${pieceSet.id}`);
        },
      },
    );
  };

  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit(handleSubmit)}
      >
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Name')}</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  autoFocus
                  data-testid="piece-set-name-input"
                  placeholder={t('e.g. Engineering')}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            {t('Cancel')}
          </Button>
          <Button
            {...adminControl(AdminControl.PIECE_SETS_CREATE_SUBMIT)}
            type="submit"
            loading={isPending}
          >
            {t('Add set')}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
};

function defaultFormValues(): FormValues {
  return { name: '' };
}

const FormSchema = CreatePieceSetRequestBody.omit({ pieces: true });
type FormValues = z.infer<typeof FormSchema>;
