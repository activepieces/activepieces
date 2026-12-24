import { ErrorCode } from '@activepieces/core-utils';
import {
  AddPieceRequestBody,
  ApFlagId,
  PackageType,
  PieceScope,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { HttpStatusCode } from 'axios';
import { t } from 'i18next';
import pako from 'pako';
import { useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';

import { AnimatedIconButton } from '@/components/custom/animated-icon-button';
import { PlusIcon } from '@/components/icons/plus';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { LockedGem } from '@/features/billing';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

import { piecesApi } from '../api/pieces-api';

const FormSchema = z.object({
  packageType: z.enum(PackageType),
  pieceName: z.string().optional(),
  scope: z.enum(PieceScope),
  pieceVersion: z.string().optional(),
  pieceArchive: z.unknown().optional(),
});

const PackageTypeSchema = z.enum(PackageType);

type InstallPieceDialogProps = {
  onInstallPiece: () => void;
  scope: PieceScope;
  pieceName?: string;
  currentVersion?: string;
  currentPackageType?: PackageType;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

const InstallPieceDialog = ({
  onInstallPiece,
  scope,
  pieceName,
  currentVersion,
  currentPackageType,
  open,
  onOpenChange,
}: InstallPieceDialogProps) => {
  const { platform } = platformHooks.useCurrentPlatform();
  const isEnabled = platform.plan.managePiecesEnabled;
  const lockedOnPlan = !platform.plan.customPiecesEnabled;
  const lockedReason = t(
    'Installing custom pieces is not available on your plan.',
  );
  const isNewVersion = pieceName !== undefined;
  const defaultValues = buildDefaultValues({
    scope,
    pieceName,
    currentPackageType,
  });

  const { data: privatePiecesEnabled } = flagsHooks.useFlag<boolean>(
    ApFlagId.PRIVATE_PIECES_ENABLED,
  );
  const archiveDisabled = !isEnabled || !privatePiecesEnabled;
  const archiveLockedReason = privatePiecesEnabled
    ? t('Uploading a piece file is not available on your plan.')
    : t('Uploading a piece file is not available on your edition.');

  const form = useForm<z.infer<typeof FormSchema>>({
    resolver: zodResolver(FormSchema),
    defaultValues,
  });
  const packageType = form.watch('packageType');

  const isControlled = open !== undefined;
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = isControlled ? open : internalOpen;
  const setOpen = (value: boolean) => {
    if (!value) {
      form.reset(defaultValues);
    }
    if (!isControlled) {
      setInternalOpen(value);
    }
    onOpenChange?.(value);
  };

  const handleArchiveUpload = async (file: File) => {
    if (file && file.name.endsWith('.tgz')) {
      try {
        const fileBuffer = await file.arrayBuffer();
        const decompressedData = pako.ungzip(new Uint8Array(fileBuffer));
        const text = new TextDecoder().decode(decompressedData);
        const packageJsonMatch = text.match(
          /package\.json.*?{[^}]*"name"\s*:\s*"([^"]+)".*?"version"\s*:\s*"([^"]+)"/s,
        );
        if (packageJsonMatch) {
          form.setValue('pieceName', packageJsonMatch[1]);
          form.setValue('pieceVersion', packageJsonMatch[2]);
          if (isNewVersion && packageJsonMatch[1] !== pieceName) {
            form.setError('pieceArchive', {
              message: archiveMismatchMessage({
                archiveName: packageJsonMatch[1],
                pieceName,
              }),
            });
          }
        } else {
          form.setError('pieceArchive', {
            message: t('package.json not found in archive'),
          });
        }
      } catch (error) {
        console.error('Error processing file:', error);
        form.setError('pieceArchive', {
          message: t('Error processing archive file'),
        });
      }
    } else {
      form.setError('pieceArchive', {
        message: t('Please upload a .tgz file'),
      });
    }
  };

  const { mutate, isPending } = useMutation<void, Error, AddPieceRequestBody>({
    mutationFn: async (data) => {
      form.clearErrors();

      if (data.packageType === PackageType.REGISTRY && !data.pieceName) {
        form.setError('pieceName', {
          message: t('Package name is required'),
        });
        throw new Error('Validation failed');
      }

      if (
        data.packageType === PackageType.ARCHIVE &&
        isNewVersion &&
        data.pieceName !== pieceName
      ) {
        form.setError('pieceArchive', {
          message: archiveMismatchMessage({
            archiveName: data.pieceName,
            pieceName,
          }),
        });
        throw new Error('Validation failed');
      }

      await piecesApi.install(data);
    },
    onSuccess: () => {
      setOpen(false);
      onInstallPiece();
      toast.success(t('Piece installed'), {
        duration: 3000,
      });
    },
    onError: (error) => {
      if (api.isError(error)) {
        if (error.response?.status === HttpStatusCode.Conflict) {
          form.setError('root.serverError', {
            message: t(
              'A piece with this name and version is already installed. Please update the version number in package.json and try again.',
            ),
          });
          return;
        }
        const serverMessage =
          api.isApError(error, ErrorCode.ENGINE_OPERATION_FAILURE) ||
          api.isApError(error, ErrorCode.VALIDATION)
            ? api.serverErrorMessage(error)
            : undefined;
        if (serverMessage) {
          form.setError('root.serverError', {
            message: serverMessage,
          });
          return;
        }
        form.setError('root.serverError', {
          message: t('Something went wrong, please try again later'),
        });
      }
    },
  });

  const handlePackageTypeChange = (value: string) => {
    const parsed = PackageTypeSchema.safeParse(value);
    if (!parsed.success) {
      return;
    }
    const next = parsed.data;
    form.setValue('packageType', next);
    if (next === PackageType.ARCHIVE) {
      form.setValue('pieceName', undefined);
      form.setValue('pieceVersion', undefined);
    } else if (isNewVersion) {
      form.setValue('pieceName', pieceName);
    }
    form.clearErrors();
  };

  const archiveTrigger = (
    <TabsTrigger
      value={PackageType.ARCHIVE}
      disabled={archiveDisabled}
      data-testid="install-piece-archive-tab"
      className="flex-1 gap-1.5"
    >
      {t('Upload a file')}
      {archiveDisabled && <LockedGem className="text-accent-11" />}
    </TabsTrigger>
  );

  const trigger = isControlled ? null : lockedOnPlan ? (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className="inline-flex"
          tabIndex={0}
          role="button"
          aria-disabled
          aria-label={lockedReason}
        >
          <AnimatedIconButton icon={PlusIcon} iconSize={16} size="sm" disabled>
            {t('Install piece')}
            <LockedGem />
          </AnimatedIconButton>
        </span>
      </TooltipTrigger>
      <TooltipContent>{lockedReason}</TooltipContent>
    </Tooltip>
  ) : (
    <DialogTrigger asChild>
      <AnimatedIconButton
        {...adminControl(AdminControl.PIECES_INSTALL_OPEN)}
        icon={PlusIcon}
        iconSize={16}
        size="sm"
      >
        {t('Install piece')}
      </AnimatedIconButton>
    </DialogTrigger>
  );

  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      {trigger}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {isNewVersion ? t('Install a new version') : t('Install a piece')}
          </DialogTitle>
          <DialogDescription>{t('From npm or a file.')}</DialogDescription>
        </DialogHeader>
        <FormProvider {...form}>
          <form
            className="flex flex-col gap-4"
            onSubmit={form.handleSubmit((data) =>
              mutate({
                projectId: authenticationSession.getProjectId()!,
                ...data,
                pieceVersion: data.pieceVersion || undefined,
              } as AddPieceRequestBody),
            )}
          >
            <Tabs value={packageType} onValueChange={handlePackageTypeChange}>
              <TabsList className="w-full">
                <TabsTrigger
                  value={PackageType.REGISTRY}
                  data-testid="install-piece-registry-tab"
                  className="flex-1"
                >
                  {t('From npm')}
                </TabsTrigger>
                {archiveDisabled ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="flex flex-1" tabIndex={0}>
                        {archiveTrigger}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>{archiveLockedReason}</TooltipContent>
                  </Tooltip>
                ) : (
                  archiveTrigger
                )}
              </TabsList>
            </Tabs>

            {packageType === PackageType.REGISTRY && (
              <div className="grid grid-cols-[1fr_auto] gap-3">
                <FormField
                  name="pieceName"
                  control={form.control}
                  render={({ field }) => (
                    <FormItem className="min-w-0">
                      <FormLabel showRequiredIndicator>
                        {t('Package name')}
                      </FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          value={field.value || ''}
                          type="text"
                          readOnly={isNewVersion}
                          placeholder="@acme/piece-billing"
                          className="font-mono"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  name="pieceVersion"
                  control={form.control}
                  render={({ field }) => (
                    <FormItem className="w-32">
                      <FormLabel>{t('Version')}</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          value={field.value || ''}
                          type="text"
                          placeholder="latest"
                          className="font-mono"
                        />
                      </FormControl>
                      {currentVersion && (
                        <FormDescription>
                          {t('Current version: {version}', {
                            version: currentVersion,
                          })}
                        </FormDescription>
                      )}
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            )}

            {packageType === PackageType.ARCHIVE && (
              <FormField
                name="pieceArchive"
                control={form.control}
                render={({
                  field: { value: _value, onChange, ...fieldProps },
                }) => (
                  <FormItem>
                    <FormLabel showRequiredIndicator>
                      {t('Piece file')}
                    </FormLabel>
                    <FormControl>
                      <Input
                        {...fieldProps}
                        data-testid="install-piece-archive"
                        type="file"
                        accept=".tgz"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) {
                            onChange(file);
                            handleArchiveUpload(file);
                          }
                        }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            {form.formState.errors.root?.serverError && (
              <FormMessage>
                {form.formState.errors.root.serverError.message}
              </FormMessage>
            )}

            <div className="flex items-center gap-2">
              <p className="mr-auto text-sm text-gray-11">
                {t('Only install pieces you trust.')}
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                {t('Cancel')}
              </Button>
              <Button
                {...adminControl(AdminControl.PIECES_INSTALL_SUBMIT)}
                loading={isPending}
                type="submit"
              >
                {t('Install')}
              </Button>
            </div>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
};

function buildDefaultValues({
  scope,
  pieceName,
  currentPackageType,
}: {
  scope: PieceScope;
  pieceName: string | undefined;
  currentPackageType: PackageType | undefined;
}): z.infer<typeof FormSchema> {
  if (currentPackageType === PackageType.ARCHIVE) {
    return { scope, packageType: PackageType.ARCHIVE };
  }
  return { scope, packageType: PackageType.REGISTRY, pieceName };
}

function archiveMismatchMessage({
  archiveName,
  pieceName,
}: {
  archiveName: string | undefined;
  pieceName: string | undefined;
}): string {
  return t('This file is {archiveName}. Upload a version of {pieceName}.', {
    archiveName,
    pieceName,
  });
}

export { InstallPieceDialog };
