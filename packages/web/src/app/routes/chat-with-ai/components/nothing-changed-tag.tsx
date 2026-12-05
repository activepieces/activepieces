import { t } from 'i18next';
import { Lock } from 'lucide-react';

import { statusColors } from '@/lib/status-colors';
import { ChatStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

export function NothingChangedTag() {
  return (
    <div
      className={cn(
        'flex h-5 items-center gap-1.5',
        statusColors.of(ChatStatus.STOPPED).text,
      )}
    >
      <Lock aria-hidden className="size-3 shrink-0" />
      <span className="text-[13px] leading-5 font-medium">
        {t('Nothing changed')}
      </span>
    </div>
  );
}
