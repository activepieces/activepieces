import { t } from 'i18next';
import { ExternalLink, FileCode2 } from 'lucide-react';
import { useMemo, useRef } from 'react';

import { CodeBlockCode } from '@/components/prompt-kit/code-block';
import { useElementSize } from '@/hooks/use-element-size';

import { ArtifactCard, artifactActions, ArtifactWell } from './artifact-card';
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

  return (
    <ArtifactCard
      icon={FileCode2}
      title={label ?? pageTitle ?? t('HTML page')}
      meta={t('HTML page')}
      actions={[
        artifactActions.copy(html),
        artifactActions.download({
          fileName,
          text: html,
          mimeType: 'text/html',
          extension: 'html',
        }),
      ]}
      expandedActions={
        <PreviewIconButton
          icon={ExternalLink}
          label={t('Open in new tab')}
          onClick={openInNewTab}
        />
      }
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
          <ArtifactWell>
            <PagePreview html={html} />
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

/* A page laid out at dock width breaks (huge headings, clipped tables): lay it out wider and scale it down. */
function PagePreview({ html }: { html: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { width } = useElementSize(ref);
  const scale =
    width > 0 && width < PAGE_MIN_WIDTH ? width / PAGE_MIN_WIDTH : 1;
  return (
    <div
      ref={ref}
      className="relative overflow-hidden"
      style={{ ...PAGE_PAPER, height: PREVIEW_HEIGHT }}
    >
      <HtmlFrame
        html={html}
        className="absolute top-0 left-0 origin-top-left border-0"
        style={{
          width: scale < 1 ? PAGE_MIN_WIDTH : '100%',
          height: PREVIEW_HEIGHT / scale,
          transform: scale < 1 ? `scale(${scale})` : undefined,
        }}
      />
    </div>
  );
}

const PAGE_MIN_WIDTH = 480;
const PREVIEW_HEIGHT = 360;

/* The page was written for a white page, whatever the app's theme. */
const PAGE_PAPER = { background: '#fff' };
