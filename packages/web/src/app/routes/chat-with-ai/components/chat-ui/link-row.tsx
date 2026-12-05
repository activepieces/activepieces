import { t } from 'i18next';
import { ArrowRight, Shield } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useAppLinks } from '@/components/prompt-kit/app-link';
import { useEmbedding } from '@/components/providers/embed-provider';
import { adminPageUtils } from '@/features/chat/lib/admin-pages';
import { focusRing } from '@/features/chat/lib/focus-ring';
import { domUtils } from '@/lib/dom-utils';
import { cn } from '@/lib/utils';

import { CardEnter } from './card-enter';
import { StatusCard, StatusCardHeader, StatusCardTile } from './status-card';

export function LinkRow({ route }: { route: string }) {
  const handlers = useAppLinks();
  const { embedState } = useEmbedding();
  const page = adminPageUtils.match(route);
  if (page === null) return null;
  const adminName = t('Platform Admin');
  if (handlers && embedState.isEmbedded) {
    return <p className="text-sm text-gray-11">{page.name}</p>;
  }
  return (
    <CardEnter>
      <Link
        to={route}
        onClick={(event) => {
          if (!handlers || !domUtils.isPlainLeftClick(event)) return;
          const opened = handlers.open({ route, name: page.name });
          if (opened) event.preventDefault();
        }}
        className={cn('block rounded-xl', focusRing)}
      >
        <StatusCard className="motion-safe:animate-none transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-2">
          <StatusCardHeader
            tile={<StatusCardTile kind="app" fallbackIcon={Shield} />}
            title={page.name}
            meta={page.name === adminName ? undefined : adminName}
            trailing={<ArrowRight aria-hidden className="size-4 text-gray-9" />}
          />
        </StatusCard>
      </Link>
    </CardEnter>
  );
}
