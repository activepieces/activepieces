import { isObject } from '@activepieces/core-utils';
import { t } from 'i18next';
import { ImageIcon, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import { TextShimmer } from '@/components/ui/text-shimmer';
import {
  AnyToolPart,
  CardSkeletonPhase,
  PendingCardKind,
  chatPartUtils,
} from '@/features/chat/lib/chat-types';
import { chatUtils } from '@/features/chat/lib/chat-utils';
import { piecesHooks } from '@/features/pieces/hooks/pieces-hooks';
import { ChatStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import { ActionReceiptCard } from './action-receipt-card';
import { cardMeta } from './chat-ui/card-meta';
import { ChatStatusText } from './chat-ui/chat-status';
import {
  StatusCard,
  StatusCardHeader,
  StatusCardTile,
} from './chat-ui/status-card';

export function CardSkeleton({
  cardKind,
  phase,
  part,
  description,
}: {
  cardKind: PendingCardKind;
  phase: CardSkeletonPhase;
  part: AnyToolPart;
  description: string | null;
}) {
  const { revealed, isLong } = useSkeletonReveal(phase === 'pending');
  const pieceName = chatPartUtils.extractPieceNames(
    isObject(part.input) ? part.input : undefined,
  )[0];
  const { summary } = piecesHooks.usePieceSummary({ name: pieceName ?? '' });

  if (!revealed) return null;

  const isImage = cardKind === 'image';
  const tile =
    pieceName && !isImage ? (
      <StatusCardTile kind="app" summary={summary} />
    ) : (
      <StatusCardTile kind="bits" icon={isImage ? ImageIcon : Zap} />
    );

  if (phase === 'failed' && !isImage) {
    const title = isObject(part.input) ? part.input.title : undefined;
    return (
      <div role="status">
        <ActionReceiptCard
          receipt={{
            toolCallId: part.toolCallId,
            actionDisplayName: typeof title === 'string' ? title : '',
            pieceName: pieceName ?? '',
            status: 'failed',
            output: undefined,
            errorMessage:
              part.state === 'output-error' ? part.errorText : undefined,
            timestamp: '',
          }}
        />
      </div>
    );
  }

  if (phase === 'failed') {
    return (
      <div role="status">
        <StatusCard className={IMAGE_MAX_WIDTH}>
          <StatusCardHeader
            tile={tile}
            title={t("Couldn't generate the image")}
            meta={cardMeta.join([
              summary?.displayName,
              cardMeta.reason(
                part.state === 'output-error' ? part.errorText : undefined,
              ),
            ])}
            trailing={<ChatStatusText status={ChatStatus.FAILED} />}
          />
        </StatusCard>
      </div>
    );
  }

  const title =
    chatPartUtils.extractToolTitles(part).activeTitle ??
    description ??
    labelForCard({ cardKind, part });
  const meta = cardMeta.join([
    summary?.displayName,
    isLong && t('Still working…'),
  ]);
  const trailing = <ChatStatusText status={ChatStatus.WORKING} />;

  if (isImage) {
    return (
      <div role="status" aria-live="off">
        <StatusCard
          className={cn(IMAGE_MAX_WIDTH, 'gap-0 overflow-hidden p-0')}
        >
          <Skeleton className="aspect-[4/3] w-full rounded-none motion-reduce:animate-none" />
          <div className="px-4 py-3">
            <StatusCardHeader
              title={title}
              meta={isLong ? meta : t('Image')}
              trailing={trailing}
            />
          </div>
        </StatusCard>
      </div>
    );
  }

  return (
    <div role="status" aria-live="off">
      <StatusCard>
        <StatusCardHeader
          tile={tile}
          title={
            <TextShimmer className="motion-reduce:animate-none motion-reduce:text-gray-12">
              {title}
            </TextShimmer>
          }
          titleText={title}
          meta={meta}
          trailing={trailing}
        />
      </StatusCard>
    </div>
  );
}

function useSkeletonReveal(active: boolean) {
  const [revealed, setRevealed] = useState(!active);
  const [isLong, setIsLong] = useState(false);

  useEffect(() => {
    if (!active) {
      setRevealed(true);
      setIsLong(false);
      return;
    }
    const revealTimer = setTimeout(() => setRevealed(true), REVEAL_DELAY_MS);
    const longTimer = setTimeout(() => setIsLong(true), LONG_RUNNING_MS);
    return () => {
      clearTimeout(revealTimer);
      clearTimeout(longTimer);
    };
  }, [active]);

  return { revealed, isLong };
}

function labelForCard({
  cardKind,
  part,
}: {
  cardKind: PendingCardKind;
  part: AnyToolPart;
}): string {
  const { activeTitle } = chatPartUtils.extractToolTitles(part);
  if (activeTitle) return activeTitle;
  if (cardKind === 'image') return t('Generating image…');
  return chatUtils.formatToolActionName({ part });
}

const REVEAL_DELAY_MS = 250;
const LONG_RUNNING_MS = 10_000;
const IMAGE_MAX_WIDTH = 'max-w-110';
