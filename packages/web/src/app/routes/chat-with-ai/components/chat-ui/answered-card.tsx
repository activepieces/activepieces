import { t } from 'i18next';
import { ChevronDown, MessageSquareText } from 'lucide-react';
import { useId, useState } from 'react';

import { cn } from '@/lib/utils';

import { AnswerPair } from '../../lib/message-parsers';

import { StatusCard, StatusCardHeader, StatusCardTile } from './status-card';

export function AnsweredCard({ pairs }: { pairs: AnswerPair[] }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (pairs.length === 0) return null;

  const single = pairs.length === 1;
  const header = (
    <StatusCardHeader
      tile={<StatusCardTile kind="bits" icon={MessageSquareText} />}
      title={
        single
          ? pairs[0].question
          : t('Answered {n} questions', { n: pairs.length })
      }
      meta={single ? pairs[0].answer : open ? undefined : answersLine(pairs)}
      trailing={
        <span className="flex items-center gap-2">
          <DoneMark />
          {!single && (
            <ChevronDown
              aria-hidden
              className={cn(
                'size-4 text-gray-11 transition-transform duration-(--dur-micro) ease-[ease]',
                open && 'rotate-180',
              )}
            />
          )}
        </span>
      }
    />
  );

  return (
    <StatusCard className="my-2">
      {single ? (
        header
      ) : (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((o) => !o)}
          className="-m-1 rounded-lg p-1 text-start outline-none focus-visible:ring-1 focus-visible:ring-gray-8"
        >
          {header}
        </button>
      )}
      {!single && open && (
        <dl
          id={listId}
          className="flex flex-col rounded-lg border border-gray-4 bg-gray-2"
        >
          {pairs.map((pair, i) => (
            <div
              key={i}
              className="flex flex-col gap-0.5 border-b border-gray-4 px-3 py-2.5 last:border-b-0 @chat-md/chat:grid @chat-md/chat:grid-cols-2 @chat-md/chat:gap-4"
            >
              <dt className="text-[13px] leading-5 text-gray-11">
                {pair.question}
              </dt>
              <dd className="text-sm text-gray-12">{pair.answer}</dd>
            </div>
          ))}
        </dl>
      )}
    </StatusCard>
  );
}

function DoneMark() {
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-[13px] leading-5 font-medium text-success-11">
      <svg aria-hidden viewBox="0 0 16 16" className="size-4">
        <circle cx="8" cy="8" r="7" className="fill-success-9" />
        <path
          d="M5 8.2l2 2 4-4.4"
          fill="none"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="stroke-on-success"
        />
      </svg>
      <span>{t('Done')}</span>
    </span>
  );
}

function answersLine(pairs: AnswerPair[]): string {
  return pairs.map((p) => p.answer).join(' · ');
}
