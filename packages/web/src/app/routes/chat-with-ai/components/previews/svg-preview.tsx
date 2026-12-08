import { t } from 'i18next';
import { Image } from 'lucide-react';
import { useMemo } from 'react';

import { CopyButton } from '@/components/custom/clipboard/copy-button';
import { DownloadButton } from '@/components/custom/download-button';
import { CodeBlockCode } from '@/components/prompt-kit/code-block';

import { cardMeta } from '../chat-ui/card-meta';

import { ArtifactCard, ArtifactWell } from './artifact-card';
import { previewUtils } from './preview-utils';

function wrapSvg(svg: string): string {
  return `<!doctype html><html><head><style>html,body{margin:0;height:100%;background:#fff}body{display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}svg{max-width:100%;max-height:100%;height:auto}</style></head><body>${svg}</body></html>`;
}

function SvgFrame({ svg, className }: { svg: string; className: string }) {
  const doc = useMemo(() => wrapSvg(svg), [svg]);
  return (
    <iframe
      title={t('SVG preview')}
      sandbox=""
      srcDoc={doc}
      className={className}
    />
  );
}

export function SvgPreview({
  svg,
  label,
  fileName = 'image',
}: {
  svg: string;
  label?: string;
  fileName?: string;
}) {
  const size = useMemo(
    () => previewUtils.formatBytes(new Blob([svg]).size),
    [svg],
  );

  return (
    <ArtifactCard
      icon={Image}
      title={label ?? t('SVG image')}
      meta={cardMeta.join([label && t('SVG image'), size])}
      actions={
        <>
          <CopyButton value={svg} variant="ghost" size="icon-sm" />
          <DownloadButton
            fileName={fileName}
            textToDownload={svg}
            mimeType="image/svg+xml"
            extension="svg"
            variant="ghost"
            size="icon-sm"
          />
        </>
      }
      renderExpanded={() => (
        <SvgFrame svg={svg} className="h-full w-full border-0 bg-white" />
      )}
      views={{
        preview: (
          <ArtifactWell>
            <SvgFrame svg={svg} className="block h-60 w-full" />
          </ArtifactWell>
        ),
        code: (
          <ArtifactWell>
            <CodeBlockCode
              code={svg}
              language="xml"
              className="max-h-60 overflow-y-auto text-[13px] [&_pre]:break-words [&_pre]:whitespace-pre-wrap"
            />
          </ArtifactWell>
        ),
      }}
    />
  );
}
