import { t } from 'i18next';
import { Info, TriangleAlert } from 'lucide-react';

import { NoteStrip } from '@/features/chat/components/note-strip';
import { useIsPlatformAdmin } from '@/hooks/authorization-hooks';

import { CreditsActionButton } from './credits-action-button';

export function ChatCreditsAlert({
  creditsExhausted,
  creditsPercentUsed,
  onDismiss,
}: ChatCreditsAlertProps) {
  const isPlatformAdmin = useIsPlatformAdmin();
  const isError = Boolean(creditsExhausted);

  const message = isError
    ? isPlatformAdmin
      ? t("You've reached your credits limit.")
      : t(
          "You've reached your credits limit. Contact a platform admin to get more credits.",
        )
    : t("You've used {percentage}% of your credits.", {
        percentage: creditsPercentUsed ?? 0,
      });

  return (
    <NoteStrip
      icon={isError ? TriangleAlert : Info}
      tone={isError ? 'warning' : 'info'}
      trailing={
        <CreditsActionButton
          className="h-6.5 shrink-0 gap-1.5 rounded-lg bg-panel px-2.5 text-xs enabled:hover:bg-gray-2 [&_svg]:size-3.5"
          variant="outline"
        />
      }
      dismissLabel={t('Dismiss')}
      onDismiss={isError ? undefined : onDismiss}
    >
      {message}
    </NoteStrip>
  );
}

type ChatCreditsAlertProps = {
  creditsExhausted?: boolean;
  creditsPercentUsed?: number | null;
  onDismiss?: () => void;
};
