import { assertNotNullOrUndefined } from '@activepieces/core-utils';
import {
  GitBranchType,
  GitPushOperationType,
  PushEverythingGitRepoRequest,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import React from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
} from '@/components/ui/form';
import { Textarea } from '@/components/ui/textarea';
import { gitSyncApi, gitSyncHooks } from '@/features/project-releases';
import { platformHooks } from '@/hooks/platform-hooks';
import { authenticationSession } from '@/lib/authentication-session';

type PushEverythingDialogProps = {
  children?: React.ReactNode;
};

const PushEverythingDialog = (props: PushEverythingDialogProps) => {
  const [open, setOpen] = React.useState(false);

  const { platform } = platformHooks.useCurrentPlatform();
  const { gitSync } = gitSyncHooks.useGitSync(
    authenticationSession.getProjectId()!,
    platform.plan.environmentsEnabled,
  );
  const form = useForm<PushEverythingGitRepoRequest>({
    defaultValues: {
      type: GitPushOperationType.PUSH_EVERYTHING,
      commitMessage: '',
    },
    resolver: zodResolver(PushEverythingGitRepoRequest),
  });

  const { mutate, isPending } = useMutation({
    mutationFn: async (request: PushEverythingGitRepoRequest) => {
      assertNotNullOrUndefined(gitSync, 'gitSync');
      await gitSyncApi.push(gitSync.id, {
        type: GitPushOperationType.PUSH_EVERYTHING,
        commitMessage: request.commitMessage,
      });
    },
    onSuccess: () => {
      toast.success(t('Pushed to Git'));
      setOpen(false);
    },
  });

  if (!gitSync || gitSync.branchType !== GitBranchType.DEVELOPMENT) {
    return null;
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{props.children}</DialogTrigger>
      <DialogContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit((data) => mutate(data))}>
            <DialogHeader>
              <DialogTitle>{t('Push everything to Git')}</DialogTitle>
              <DialogDescription>
                {t(
                  'Pushes all published flows, connections and tables to the connected Git repository.',
                )}
              </DialogDescription>
            </DialogHeader>
            <FormField
              control={form.control}
              name="commitMessage"
              render={({ field }) => (
                <FormItem className="mt-4 mb-2 gap-2 flex flex-col">
                  <FormLabel>{t('Commit message')}</FormLabel>
                  <FormControl>
                    <Textarea {...field} />
                  </FormControl>
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setOpen(false);
                  form.reset();
                }}
              >
                {t('Cancel')}
              </Button>
              <Button
                type="submit"
                loading={isPending}
                onClick={form.handleSubmit((data) => mutate(data))}
              >
                {t('Push to Git')}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

PushEverythingDialog.displayName = 'PushEverythingDialog';
export { PushEverythingDialog };
