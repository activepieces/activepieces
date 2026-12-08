import { t } from 'i18next';
import { Braces } from 'lucide-react';
import { useMemo } from 'react';

import { SimpleJsonViewer } from '@/components/custom/simple-json-viewer';
import { CodeBlockCode } from '@/components/prompt-kit/code-block';

import { cardMeta } from '../chat-ui/card-meta';

import { ArtifactCard, artifactActions, ArtifactWell } from './artifact-card';
import { previewUtils, TableData } from './preview-utils';
import { SpreadsheetTable } from './spreadsheet-preview';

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
  const table = useMemo(() => previewUtils.jsonToTable(data), [data]);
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
      actions={[
        artifactActions.copy(pretty),
        artifactActions.download({
          fileName,
          text: pretty,
          mimeType: 'application/json',
          extension: 'json',
        }),
      ]}
      renderExpanded={() => (
        <ArtifactWell className="max-h-full overflow-auto bg-panel">
          <JsonTree data={data} table={table} expanded />
        </ArtifactWell>
      )}
      views={{
        preview: (
          <ArtifactWell className="bg-panel">
            <JsonTree data={data} table={table} />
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

/* A list of flat records reads best as a table; anything else stays a tree with calm (not orange) strings. */
function JsonTree({
  data,
  table,
  expanded = false,
}: {
  data: unknown;
  table: TableData | null;
  expanded?: boolean;
}) {
  if (table) {
    return expanded ? (
      <SpreadsheetTable table={table} maxRows={5000} />
    ) : (
      <SpreadsheetTable table={table} className="max-h-70" />
    );
  }
  return (
    <div className="[&_.node-ellipsis]:text-gray-9! [&_.string-value]:text-gray-11">
      <SimpleJsonViewer
        data={data}
        hideCopyButton
        maxHeight={expanded ? 10000 : 320}
        collapseDepth={1}
        fontSize="13px"
      />
    </div>
  );
}
