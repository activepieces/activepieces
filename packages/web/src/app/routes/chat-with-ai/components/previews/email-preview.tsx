import { t } from 'i18next';
import { Mail } from 'lucide-react';
import { useMemo } from 'react';

import { CopyButton } from '@/components/custom/clipboard/copy-button';
import { DownloadButton } from '@/components/custom/download-button';
import { Markdown } from '@/components/prompt-kit/markdown';
import { cn } from '@/lib/utils';

import { cardMeta } from '../chat-ui/card-meta';

import { ArtifactCard, ArtifactWell } from './artifact-card';
import { previewUtils } from './preview-utils';

export function EmailPreview({
  content,
  label,
  fileName = 'email',
  streaming = false,
}: {
  content: string;
  label?: string;
  fileName?: string;
  streaming?: boolean;
}) {
  const email = useMemo(() => previewUtils.parseEmail(content), [content]);

  const body = (
    <div className="px-4 py-3 text-sm">
      <Markdown isAnimating={streaming}>{email.body}</Markdown>
    </div>
  );

  return (
    <ArtifactCard
      icon={Mail}
      title={label ?? email.subject ?? t('Email')}
      meta={cardMeta.join([
        t('Email draft'),
        email.to && t('to {recipient}', { recipient: email.to }),
      ])}
      actions={
        <>
          <CopyButton value={content} variant="ghost" size="icon-sm" />
          <DownloadButton
            fileName={fileName}
            textToDownload={content}
            mimeType="text/plain"
            extension="txt"
            variant="ghost"
            size="icon-sm"
          />
        </>
      }
      renderExpanded={streaming ? undefined : () => body}
    >
      <ArtifactWell className="bg-panel">
        <div className={cn(!streaming && 'max-h-80 overflow-auto')}>{body}</div>
      </ArtifactWell>
    </ArtifactCard>
  );
}
