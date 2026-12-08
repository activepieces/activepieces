import { t } from 'i18next';
import { Braces } from 'lucide-react';
import { useMemo } from 'react';

import { CopyButton } from '@/components/custom/clipboard/copy-button';
import { DownloadButton } from '@/components/custom/download-button';
import { SimpleJsonViewer } from '@/components/custom/simple-json-viewer';
import { CodeBlockCode } from '@/components/prompt-kit/code-block';

import { cardMeta } from '../chat-ui/card-meta';

import { ArtifactCard, ArtifactWell } from './artifact-card';
import { previewUtils } from './preview-utils';

export function JsonPreview({
  data,
  label,
  kindLabel,
  fileName = 'data',
}: {
  data: unknown;
  label?: string;
  kindLabel?: string;
  fileName?: string;
}) {
  const pretty = useMemo(() => JSON.stringify(data, null, 2), [data]);
  const { count, kind } = previewUtils.jsonSize(data);
  const size =
    kind === 'fields'
      ? t('{count, plural, =1 {# field} other {# fields}}', { count })
      : t('{count, plural, =1 {# item} other {# items}}', { count });

  return (
    <ArtifactCard
      icon={Braces}
      title={label ?? t('JSON')}
      meta={cardMeta.join([label ? kindLabel : undefined, size])}
      actions={
        <>
          <CopyButton value={pretty} variant="ghost" size="icon-sm" />
          <DownloadButton
            fileName={fileName}
            textToDownload={pretty}
            mimeType="application/json"
            extension="json"
            variant="ghost"
            size="icon-sm"
          />
        </>
      }
      renderExpanded={() => (
        <SimpleJsonViewer
          data={data}
          hideCopyButton
          maxHeight={10000}
          collapseDepth={1}
          fontSize="13px"
        />
      )}
      views={{
        preview: (
          <ArtifactWell className="bg-panel">
            <SimpleJsonViewer
              data={data}
              hideCopyButton
              maxHeight={320}
              collapseDepth={1}
              fontSize="13px"
            />
          </ArtifactWell>
        ),
        code: (
          <ArtifactWell>
            <CodeBlockCode
              code={pretty}
              language="json"
              className="max-h-80 text-[13px] [&_pre]:break-words [&_pre]:whitespace-pre-wrap"
            />
          </ArtifactWell>
        ),
      }}
    />
  );
}
