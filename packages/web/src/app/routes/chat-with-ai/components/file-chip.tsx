import { t } from 'i18next';
import { LucideIcon, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { chatFileUtils } from '@/features/chat/lib/chat-file-utils';
import { focusRing } from '@/features/chat/lib/focus-ring';
import { MOTION } from '@/features/workspace/lib/chat-layout';
import { cn } from '@/lib/utils';

export function ComposerFileChip({
  file,
  onRemove,
}: {
  file: File;
  onRemove: () => void;
}) {
  const reduced = useReducedMotion();
  const kind = chatFileUtils.kindOf({ name: file.name, mediaType: file.type });
  return (
    <motion.div
      className="flex h-12 w-60 shrink-0 items-center gap-2 rounded-[10px] border border-gray-6 bg-panel pr-1.5 pl-1.5"
      onClick={(event) => event.stopPropagation()}
      layout={reduced ? false : 'position'}
      transition={{ layout: { duration: MOTION.fast, ease: 'easeInOut' } }}
      initial={{ opacity: 0, scale: reduced ? 1 : 0.97 }}
      animate={{
        opacity: 1,
        scale: 1,
        transition: { duration: MOTION.base, ease: MOTION.easeOut },
      }}
      exit={{
        opacity: 0,
        transition: {
          duration: reduced ? 0 : MOTION.fast,
          ease: MOTION.easeOut,
        },
      }}
    >
      {kind.isImage ? (
        <FileObjectThumb file={file} className="size-[34px] rounded-[7px]" />
      ) : (
        <FileIconThumb
          icon={kind.icon}
          className="size-[34px] rounded-[7px] bg-gray-3"
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <TextWithTooltip tooltipMessage={file.name}>
          <span className="truncate text-sm leading-4.5 text-gray-12">
            {file.name}
          </span>
        </TextWithTooltip>
        <span className="whitespace-nowrap text-xs leading-4 text-gray-11">
          {kind.label} · {chatFileUtils.formatSize({ bytes: file.size })}
        </span>
      </div>
      <button
        type="button"
        aria-label={t('Remove file')}
        onClick={onRemove}
        className={cn(
          'flex size-6 shrink-0 items-center justify-center rounded-md text-gray-10 transition-colors duration-(--dur-micro) ease-[ease] hover:text-gray-12',
          focusRing,
        )}
      >
        <X className="size-3" />
      </button>
    </motion.div>
  );
}

export function ComposerFileRow({ children }: { children: React.ReactNode }) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const measure = useCallback(() => {
    const row = rowRef.current;
    if (!row) return;
    const start = row.scrollLeft > 1;
    const end = row.scrollLeft + row.clientWidth < row.scrollWidth - 1;
    setEdges((prev) =>
      prev.start === start && prev.end === end ? prev : { start, end },
    );
  }, []);
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(row);
    const children = new MutationObserver((records) => {
      const added = records
        .flatMap((record) => [...record.addedNodes])
        .filter((node) => node instanceof HTMLElement)
        .at(-1);
      added?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      measure();
    });
    children.observe(row, { childList: true });
    return () => {
      resize.disconnect();
      children.disconnect();
    };
  }, [measure]);
  return (
    <div
      ref={rowRef}
      onScroll={measure}
      className={cn(
        'flex gap-2 overflow-x-auto overflow-y-hidden pb-1 empty:hidden [scrollbar-width:thin] [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-6',
        edges.start && edges.end && 'mask-x-from-90% mask-x-to-100%',
        edges.start && !edges.end && 'mask-l-from-90% mask-l-to-100%',
        !edges.start && edges.end && 'mask-r-from-90% mask-r-to-100%',
      )}
    >
      {children}
    </div>
  );
}

export function SentFileChip({
  name,
  mediaType,
  url,
}: {
  name: string;
  mediaType: string;
  url: string;
}) {
  const kind = chatFileUtils.kindOf({ name, mediaType });
  const [imageFailed, setImageFailed] = useState(false);
  return (
    <div className="flex w-56 max-w-full items-center gap-2.5 rounded-[10px] border border-gray-6 bg-panel py-1.5 pr-3 pl-1.5">
      {kind.isImage && url !== '' && !imageFailed ? (
        <img
          src={url}
          alt=""
          onError={() => setImageFailed(true)}
          className="size-9 shrink-0 rounded-lg border border-gray-5 bg-gray-3 object-cover"
        />
      ) : (
        <FileIconThumb
          icon={kind.icon}
          className="size-9 rounded-lg border border-gray-5 bg-gray-3"
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <TextWithTooltip tooltipMessage={name}>
          <span className="truncate text-sm leading-5 text-gray-12">
            {name}
          </span>
        </TextWithTooltip>
        <span className="text-sm leading-5 text-gray-11">{kind.label}</span>
      </div>
    </div>
  );
}

function FileIconThumb({
  icon: Icon,
  className,
}: {
  icon: LucideIcon;
  className: string;
}) {
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center text-gray-11',
        className,
      )}
    >
      <Icon className="size-4" />
    </span>
  );
}

function FileObjectThumb({
  file,
  className,
}: {
  file: File;
  className: string;
}) {
  const showFile = useCallback(
    (img: HTMLImageElement | null) => {
      if (img === null) return;
      const objectUrl = URL.createObjectURL(file);
      img.src = objectUrl;
      return () => URL.revokeObjectURL(objectUrl);
    },
    [file],
  );
  return (
    <span className={cn('shrink-0 overflow-hidden bg-gray-3', className)}>
      <img ref={showFile} alt="" className="size-full object-cover" />
    </span>
  );
}
