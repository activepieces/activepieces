import { ApErrorParams, ErrorCode } from '@activepieces/core-utils';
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
  packageType: z.nativeEnum(PackageType),
  pieceName: z.string().optional(),
  scope: z.nativeEnum(PieceScope),
  pieceVersion: z.string().optional(),
  pieceArchive: z.unknown().optional(),
});

type InstallPieceDialogProps = {
  onInstallPiece: () => void;
  scope: PieceScope;
  pieceName?: string;
  currentVersion?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

const InstallPieceDialog = ({
  onInstallPiece,
  scope,
  pieceName,
  currentVersion,
  open,
  onOpenChange,
}: InstallPieceDialogProps) => {
  const { platform } = platformHooks.useCurrentPlatform();
  const isEnabled = platform.plan.managePiecesEnabled;
  const lockedOnPlan = !platform.plan.customPiecesEnabled;
  const lockedReason = t(
    'Installing custom pieces is not available on your plan.',
  );
  const isControlled = open !== undefined;
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = isControlled ? open : internalOpen;
  const setOpen = (value: boolean) => {
    if (!isControlled) {
      setInternalOpen(value);
    }
    onOpenChange?.(value);
  };
  const isNewVersion = pieceName !== undefined;

  const { data: privatePiecesEnabled } = flagsHooks.useFlag<boolean>(
    ApFlagId.PRIVATE_PIECES_ENABLED,
  );
  const archiveDisabled = !isEnabled || !privatePiecesEnabled;

  const form = useForm<z.infer<typeof FormSchema>>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      scope,
      packageType: PackageType.REGISTRY,
      pieceName,
    },
  });
  const packageType = form.watch('packageType');

  const handleArchiveUpload = async (file: File) => {
    if (file && file.name.endsWith('.tgz')) {
      try {
        const fileBuffer = await file.arrayBuffer();
        const decompressedData = pako.ungzip(new Uint8Array(fileBuffer));
        const text = new TextDecoder().decode(decompressedData);

        // Look for package.json content in the decompressed data
        const packageJsonMatch = text.match(
          /package\.json.*?{[^}]*"name"\s*:\s*"([^"]+)".*?"version"\s*:\s*"([^"]+)"/s,
        );
        if (packageJsonMatch) {
          form.setValue('pieceName', packageJsonMatch[1]);
          form.setValue('pieceVersion', packageJsonMatch[2]);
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

      if (data.packageType === PackageType.REGISTRY) {
        if (!data.pieceName) {
          form.setError('pieceName', {
            message: t('Package name is required'),
          });
        }
        if (!data.pieceName) {
          throw new Error('Validation failed');
        }
      }

      await piecesApi.install(data);
    },
    onSuccess: () => {
      setOpen(false);
      form.reset();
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
        const responseData = error.response?.data as ApErrorParams | undefined;
        if (
          (responseData?.code === ErrorCode.ENGINE_OPERATION_FAILURE ||
            responseData?.code === ErrorCode.VALIDATION) &&
          responseData.params.message
        ) {
          form.setError('root.serverError', {
            message: responseData.params.message,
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
    const next = value as PackageType;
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
                    <TooltipContent>
                      {t(
                        'Uploading a piece file is not available on your edition.',
                      )}
                    </TooltipContent>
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

export { InstallPieceDialog };
