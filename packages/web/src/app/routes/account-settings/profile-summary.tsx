import {
  AP_MAXIMUM_PROFILE_PICTURE_SIZE,
  PROFILE_PICTURE_ALLOWED_TYPES,
} from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { Camera } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';

import { adminSurface } from '@/app/components/admin';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { UserAvatar } from '@/components/custom/user-avatar';
import { userHooks, userMutations } from '@/hooks/user-hooks';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

import { ProfilePictureDialog } from './profile-picture-dialog';

export function ProfileSummary() {
  const { data: user } = userHooks.useCurrentUser();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const avatarButtonRef = useRef<HTMLButtonElement>(null);
  const [pendingPicture, setPendingPicture] = useState<File | null>(null);

  const uploadMutation = userMutations.useUploadProfilePicture({
    onSuccess: () => {
      setPendingPicture(null);
      userHooks.invalidateCurrentUser(queryClient);
      toast.success(t('Profile picture updated successfully'));
    },
    onError: (error: Error) => {
      toast.error(
        api.extractServerErrorMessage(
          error,
          t('Failed to upload profile picture'),
        ),
      );
    },
  });

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    if (file.size > AP_MAXIMUM_PROFILE_PICTURE_SIZE) {
      toast.error(t('File size exceeds 5MB limit'));
      return;
    }
    if (!PROFILE_PICTURE_ALLOWED_TYPES.includes(file.type)) {
      toast.error(t('Invalid file type. Allowed types: JPEG, PNG, GIF, WEBP'));
      return;
    }
    setPendingPicture(file);
  };

  const handleAvatarClick = () => {
    if (uploadMutation.isPending) {
      return;
    }
    fileInputRef.current?.click();
  };

  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ');
  const email = user?.email ?? '';

  return (
    <section
      data-testid="account-profile-summary"
      className={cn(adminSurface.card, 'flex items-center gap-4 p-5')}
    >
      <button
        ref={avatarButtonRef}
        type="button"
        aria-label={t('Change profile picture')}
        className="group relative shrink-0 cursor-pointer rounded-full outline-none aria-disabled:cursor-not-allowed"
        onClick={handleAvatarClick}
        aria-disabled={uploadMutation.isPending}
        aria-busy={uploadMutation.isPending}
      >
        <span className="flex rounded-full outline-offset-[3px] outline-gray-7 group-hover:outline group-focus-visible:outline-2 group-focus-visible:outline-gray-8">
          <UserAvatar
            name={fullName}
            email={email}
            size={64}
            disableTooltip
            imageUrl={user?.imageUrl}
          />
        </span>
        <span className="absolute right-0 bottom-0 flex size-6 items-center justify-center rounded-full border bg-panel text-gray-11 transition-colors group-hover:border-gray-7 group-hover:bg-gray-3 group-hover:text-gray-12">
          <Camera className="size-3" />
        </span>
      </button>
      <input
        ref={fileInputRef}
        type="file"
        data-testid="account-picture-input"
        accept={PROFILE_PICTURE_ALLOWED_TYPES.join(',')}
        className="hidden"
        onChange={handleFileChange}
        disabled={uploadMutation.isPending}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <TextWithTooltip tooltipMessage={fullName || email}>
          <p className="truncate text-lg font-semibold tracking-tight text-gray-12">
            {fullName || email}
          </p>
        </TextWithTooltip>
        {fullName && (
          <TextWithTooltip tooltipMessage={email}>
            <p className="truncate text-sm text-gray-11">{email}</p>
          </TextWithTooltip>
        )}
      </div>
      <ProfilePictureDialog
        file={pendingPicture}
        isSaving={uploadMutation.isPending}
        onCancel={() => setPendingPicture(null)}
        onChooseAnother={() => fileInputRef.current?.click()}
        onSave={(file) => uploadMutation.mutate(file)}
        returnFocusRef={avatarButtonRef}
      />
    </section>
  );
}
