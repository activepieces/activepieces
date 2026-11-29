import { isNil } from '@activepieces/core-utils';
import { t } from 'i18next';
import { Mail, User } from 'lucide-react';
import { ReactNode, useRef, useState } from 'react';

import { adminSurface } from '@/app/components/admin';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Button } from '@/components/ui/button';
import { userHooks } from '@/hooks/user-hooks';
import { cn } from '@/lib/utils';

import { NameEditor } from './name-editor';

export function AccountDetailsCard() {
  const { data: user } = userHooks.useCurrentUser();
  const [isEditingName, setIsEditingName] = useState(false);
  const editNameButtonRef = useRef<HTMLButtonElement>(null);

  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ');

  const closeNameEditor = () => {
    setIsEditingName(false);
    requestAnimationFrame(() => editNameButtonRef.current?.focus());
  };

  return (
    <section
      data-testid="account-details-card"
      className={cn(adminSurface.card, 'flex flex-col gap-1 p-2')}
    >
      {isEditingName && user ? (
        <DetailRow icon={<User />}>
          <NameEditor
            firstName={user.firstName}
            lastName={user.lastName}
            onDone={closeNameEditor}
          />
        </DetailRow>
      ) : (
        <DetailRow
          icon={<User />}
          label={t('Name')}
          value={fullName}
          action={
            isNil(user?.externalId) && (
              <Button
                ref={editNameButtonRef}
                type="button"
                variant="link"
                className="h-auto p-0 font-medium"
                aria-label={t('Edit name')}
                onClick={() => setIsEditingName(true)}
              >
                {t('Edit')}
              </Button>
            )
          }
        />
      )}
      <DetailRow icon={<Mail />} label={t('Email')} value={user?.email ?? ''} />
    </section>
  );
}

function DetailRow(props: DetailRowProps) {
  const editing = 'children' in props;
  return (
    <div
      className={cn(
        'flex gap-3 rounded-lg p-3',
        editing ? 'items-start bg-gray-2' : 'items-center',
      )}
    >
      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent-3 text-accent-11 [&_svg]:size-4">
        {props.icon}
      </div>
      {editing ? (
        props.children
      ) : (
        <>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm text-gray-11">{props.label}</span>
            <TextWithTooltip tooltipMessage={props.value}>
              <span className="truncate text-sm font-medium text-gray-12">
                {props.value}
              </span>
            </TextWithTooltip>
          </div>
          {props.action && <div className="shrink-0">{props.action}</div>}
        </>
      )}
    </div>
  );
}

type DetailRowProps =
  | {
      icon: ReactNode;
      label: string;
      value: string;
      action?: ReactNode;
    }
  | {
      icon: ReactNode;
      children: ReactNode;
    };
