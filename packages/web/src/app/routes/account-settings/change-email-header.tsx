import { t } from 'i18next';
import { ReactNode } from 'react';
import { Trans } from 'react-i18next';

import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { userHooks } from '@/hooks/user-hooks';

export function CurrentEmailHeader() {
  const { data: user } = userHooks.useCurrentUser();
  return (
    <ChangeEmailHeader
      title={t('Change email')}
      description={
        <Trans
          i18nKey="Currently <b>{email}</b>"
          values={{ email: user?.email ?? '' }}
          components={EMPHASIS}
        />
      }
    />
  );
}

export function ChangeEmailHeader({
  title,
  description,
}: {
  title: string;
  description?: ReactNode;
}) {
  return (
    <DialogHeader>
      <DialogTitle>{title}</DialogTitle>
      {description && <DialogDescription>{description}</DialogDescription>}
    </DialogHeader>
  );
}

export const EMPHASIS = { b: <span className="font-medium text-gray-12" /> };
