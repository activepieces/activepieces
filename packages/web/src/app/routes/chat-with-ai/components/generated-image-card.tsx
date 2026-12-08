import { ImageGeneratedEvent } from '@activepieces/shared';
import { t } from 'i18next';
import { ImageIcon } from 'lucide-react';
import { useState } from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import { ImageDialog } from '@/features/chat/chat-message/image-dialog';

import { cardMeta } from './chat-ui/card-meta';
import {
  ArtifactCard,
  artifactActions,
  ArtifactWell,
} from './previews/artifact-card';
import { ImageSize, previewUtils } from './previews/preview-utils';

export function GeneratedImageCard({ image }: { image: ImageGeneratedEvent }) {
  return (
    <ImageArtifact
      url={image.url}
      title={image.caption ?? image.prompt ?? t('Generated image')}
    />
  );
}

export function ImageArtifact({
  url,
  title,
  size,
  fileName,
  defaultOpen,
}: ImageArtifactProps) {
  const [viewerOpen, setViewerOpen] = useState(false);
  const [natural, setNatural] = useState<ImageSize | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(defaultOpen ?? true);

  return (
    <div
      className="max-w-full"
      style={open ? { width: previewUtils.imageCardWidth(natural) } : undefined}
    >
      <ArtifactCard
        icon={ImageIcon}
        title={title}
        meta={cardMeta.join([
          t('Image'),
          natural && `${natural.width} × ${natural.height}`,
          size,
        ])}
        defaultOpen={defaultOpen}
        onOpenChange={setOpen}
        actions={[artifactActions.downloadUrl(url, fileName)]}
        onExpand={failed ? undefined : () => setViewerOpen(true)}
      >
        {failed ? (
          <ArtifactWell>
            <p className="px-4 py-3 text-[13px] text-gray-11">
              {t("Couldn't load this image. Download it instead.")}
            </p>
          </ArtifactWell>
        ) : (
          <button
            type="button"
            onClick={() => setViewerOpen(true)}
            aria-label={t('Open {name} full size', { name: title })}
            className="relative block w-full cursor-zoom-in overflow-hidden rounded-lg bg-gray-2"
          >
            {!natural && (
              <Skeleton className="aspect-[4/3] w-full rounded-lg motion-reduce:animate-none" />
            )}
            <img
              src={url}
              alt={title}
              onLoad={(event) =>
                setNatural({
                  width: event.currentTarget.naturalWidth,
                  height: event.currentTarget.naturalHeight,
                })
              }
              onError={() => setFailed(true)}
              className={
                natural
                  ? 'mx-auto block h-auto max-h-120 w-full object-contain'
                  : 'absolute inset-0 size-full opacity-0'
              }
            />
          </button>
        )}
      </ArtifactCard>
      <ImageDialog
        open={viewerOpen}
        onOpenChange={setViewerOpen}
        imageUrl={url}
      />
    </div>
  );
}

type ImageArtifactProps = {
  url: string;
  title: string;
  size?: string;
  fileName?: string;
  defaultOpen?: boolean;
};
