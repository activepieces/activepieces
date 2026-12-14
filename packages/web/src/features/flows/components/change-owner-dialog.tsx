import { FlowOperationType, PopulatedFlow } from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { useEffect, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';

import { SearchableSelect } from '@/components/custom/searchable-select';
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
import { FormField, FormItem, FormMessage } from '@/components/ui/form';
import {
  MemberListFooter,
  memberListOverride,
} from '@/features/members/components/member-list-footer';
import { projectMembersHooks } from '@/features/members/hooks/project-members-hooks';
import { userHooks } from '@/hooks/user-hooks';

import { flowsApi } from '../api/flows-api';

const ChangeOwnerFormSchema = z.object({
  ownerId: z.string({ message: t('Please select an owner') }),
});

type ChangeOwnerFormSchema = z.infer<typeof ChangeOwnerFormSchema>;

type ChangeOwnerDialogProps = {
  children: React.ReactNode;
  flow: PopulatedFlow;
  onOwnerChange: () => void;
};

const ChangeOwnerDialog = ({
  children,
  flow,
  onOwnerChange,
}: ChangeOwnerDialogProps) => {
  const picker = projectMembersHooks.useMemberPicker();
  const { data: currentOwner } = userHooks.useUserById(flow.ownerId ?? null);
  const [pickedOwner, setPickedOwner] = useState<OwnerOption | null>(null);
  const [isDialogOpened, setIsDialogOpened] = useState(false);
  const options = picker.members.map((member) => ({
    value: member.userId,
    label: ownerLabel(member.user),
  }));

  const form = useForm<ChangeOwnerFormSchema>({
    resolver: zodResolver(ChangeOwnerFormSchema),
    defaultValues: {
      ownerId: flow.ownerId ?? '',
    },
  });

  useEffect(() => {
    if (isDialogOpened) {
      form.reset({
        ownerId: flow.ownerId ?? '',
      });
    }
  }, [isDialogOpened, flow.ownerId, form]);
  const { mutate, isPending } = useMutation<
    PopulatedFlow,
    Error,
    ChangeOwnerFormSchema
  >({
    mutationFn: async (data) => {
      return await flowsApi.update(flow.id, {
        type: FlowOperationType.UPDATE_OWNER,
        request: {
          ownerId: data.ownerId,
        },
      });
    },
    onSuccess: () => {
      onOwnerChange();
      setIsDialogOpened(false);
      setPickedOwner(null);
      toast.success(t('Flow owner has been updated'));
    },
  });

  return (
    <Dialog
      onOpenChange={(open) => {
        setIsDialogOpened(open);
        setPickedOwner(null);
        picker.setSearch('');
      }}
      open={isDialogOpened}
    >
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('Change Flow Owner')}</DialogTitle>
          <DialogDescription>
            {t('Select a team member to take ownership of this flow.')}
          </DialogDescription>
        </DialogHeader>
        <FormProvider {...form}>
          <form onSubmit={form.handleSubmit((data) => mutate(data))}>
            <FormField
              control={form.control}
              name="ownerId"
              render={({ field }) => (
                <FormItem>
                  <SearchableSelect<string>
                    value={field.value || undefined}
                    onChange={(value) => {
                      field.onChange(value ?? '');
                      picker.setSearch('');
                      setPickedOwner(
                        options.find((option) => option.value === value) ??
                          null,
                      );
                    }}
                    placeholder={t('Select Owner')}
                    disabled={!picker.isEnabled}
                    options={options}
                    cachedOptions={[
                      ...(currentOwner
                        ? [
                            {
                              value: currentOwner.id,
                              label: ownerLabel(currentOwner),
                            },
                          ]
                        : []),
                      ...(pickedOwner ? [pickedOwner] : []),
                    ]}
                    refreshOnSearch={picker.setSearch}
                    listOverride={memberListOverride(picker)}
                    listFooter={<MemberListFooter picker={picker} />}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
            {form?.formState?.errors?.root?.serverError && (
              <FormMessage>
                {form.formState.errors.root.serverError.message}
              </FormMessage>
            )}
            <DialogFooter>
              <Button type="submit" loading={isPending}>
                {t('Transfer')}
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
};

function ownerLabel(user: {
  firstName: string;
  lastName: string;
  email: string;
}) {
  return `${user.firstName} ${user.lastName} (${user.email})`;
}

type OwnerOption = { value: string; label: string };

export { ChangeOwnerDialog };
