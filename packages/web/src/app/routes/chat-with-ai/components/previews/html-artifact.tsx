import { t } from 'i18next';
import { ExternalLink, FileCode2 } from 'lucide-react';
import { useMemo } from 'react';

import { CopyButton } from '@/components/custom/clipboard/copy-button';
import { DownloadButton } from '@/components/custom/download-button';
import { CodeBlockCode } from '@/components/prompt-kit/code-block';

import { ArtifactCard, ArtifactWell } from './artifact-card';
import { HtmlFrame, useOpenHtmlInNewTab } from './html-preview';
import { PreviewIconButton } from './preview-card';
import { previewUtils } from './preview-utils';

export function HtmlArtifact({
  html,
  label,
  fileName = 'page',
}: {
  html: string;
  label?: string;
  fileName?: string;
}) {
  const openInNewTab = useOpenHtmlInNewTab(html);
  const pageTitle = useMemo(() => previewUtils.htmlTitle(html), [html]);
  const openButton = (className?: string) => (
    <PreviewIconButton
      icon={ExternalLink}
      label={t('Open in new tab')}
      onClick={openInNewTab}
      className={className}
    />
  );

  return (
    <ArtifactCard
      icon={FileCode2}
      title={label ?? pageTitle ?? t('HTML page')}
      meta={t('HTML page')}
      actions={
        <>
          {openButton('hidden @chat-sm/chat:inline-flex')}
          <CopyButton value={html} variant="ghost" size="icon-sm" />
          <DownloadButton
            fileName={fileName}
            textToDownload={html}
            mimeType="text/html"
            extension="html"
            variant="ghost"
            size="icon-sm"
          />
        </>
      }
      expandedActions={openButton()}
      renderExpanded={() => (
        <div
          className="h-full overflow-hidden rounded-lg border border-gray-4"
          style={PAGE_PAPER}
        >
          <HtmlFrame html={html} className="block size-full" />
        </div>
      )}
      views={{
        preview: (
          <ArtifactWell className="[&>iframe]:block">
            <HtmlFrame html={html} />
          </ArtifactWell>
        ),
        code: (
          <ArtifactWell>
            <CodeBlockCode
              code={html}
              language="html"
              className="max-h-90 overflow-y-auto text-[13px] [&_pre]:break-words [&_pre]:whitespace-pre-wrap"
            />
          </ArtifactWell>
        ),
      }}
    />
  );
}

/* The page was written for a white page, whatever the app's theme. */
const PAGE_PAPER = { background: '#fff' };
