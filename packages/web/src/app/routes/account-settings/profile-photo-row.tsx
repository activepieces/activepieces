import {
  AP_MAXIMUM_PROFILE_PICTURE_SIZE,
  PROFILE_PICTURE_ALLOWED_TYPES,
} from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { useRef, useState } from 'react';
import { toast } from 'sonner';

import { UserAvatar } from '@/components/custom/user-avatar';
import { Button } from '@/components/ui/button';
import { userHooks, userMutations } from '@/hooks/user-hooks';
import { api } from '@/lib/api';

import { AccountRow } from './account-row';
import { ProfilePictureDialog } from './profile-picture-dialog';

export function ProfilePhotoRow() {
  const { data: user } = userHooks.useCurrentUser();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const avatarButtonRef = useRef<HTMLButtonElement>(null);
  const [pendingPicture, setPendingPicture] = useState<File | null>(null);

  const uploadMutation = userMutations.useUploadProfilePicture({
    onSuccess: () => {
      setPendingPicture(null);
      userHooks.invalidateCurrentUser(queryClient);
      toast.success(t('Photo updated'));
    },
    onError: (error: Error) => {
      toast.error(
        api.extractServerErrorMessage(
          error,
          t("Couldn't upload the photo. Try again."),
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
      toast.error(t('This photo is over 5 MB. Choose a smaller one.'));
      return;
    }
    if (!PROFILE_PICTURE_ALLOWED_TYPES.includes(file.type)) {
      toast.error(t('Use a JPEG, PNG, GIF or WEBP image.'));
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
    <AccountRow
      settingId="profile.photo"
      label={t('Photo')}
      description={t('JPEG, PNG, GIF or WEBP, up to 5 MB.')}
      media={
        <UserAvatar
          name={fullName}
          email={email}
          size={40}
          disableTooltip
          imageUrl={user?.imageUrl}
        />
      }
      action={
        <>
          <Button
            ref={avatarButtonRef}
            type="button"
            variant="outline"
            size="sm"
            data-testid="account-profile-summary"
            loading={uploadMutation.isPending}
            onClick={handleAvatarClick}
          >
            {t('Change photo')}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            data-testid="account-picture-input"
            accept={PROFILE_PICTURE_ALLOWED_TYPES.join(',')}
            className="hidden"
            onChange={handleFileChange}
            disabled={uploadMutation.isPending}
          />
          <ProfilePictureDialog
            file={pendingPicture}
            isSaving={uploadMutation.isPending}
            onCancel={() => setPendingPicture(null)}
            onChooseAnother={() => fileInputRef.current?.click()}
            onSave={(file) => uploadMutation.mutate(file)}
            returnFocusRef={avatarButtonRef}
          />
        </>
      }
    />
  );
}
