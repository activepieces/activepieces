import { t } from 'i18next';
import { FileText } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';

import { Markdown } from '@/components/prompt-kit/markdown';

import { cardMeta } from '../chat-ui/card-meta';

import { ArtifactCard, artifactActions, ArtifactWell } from './artifact-card';
import { previewUtils } from './preview-utils';

export function DocumentPreview({
  markdown,
  label,
  fileName = 'document',
  streaming = false,
  defaultOpen,
}: {
  markdown: string;
  label?: string;
  fileName?: string;
  streaming?: boolean;
  defaultOpen?: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const doc = useMemo(() => previewUtils.splitDocument(markdown), [markdown]);
  const body = label ? markdown : doc.body;

  useEffect(() => {
    if (streaming && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [markdown, streaming]);

  return (
    <ArtifactCard
      defaultOpen={defaultOpen}
      icon={FileText}
      title={label ?? doc.title ?? t('Document')}
      meta={cardMeta.join([
        t('Document'),
        doc.sections > 0 &&
          t('{count, plural, =1 {# section} other {# sections}}', {
            count: doc.sections,
          }),
      ])}
      actions={[
        artifactActions.copy(markdown),
        artifactActions.download({
          fileName,
          text: markdown,
          mimeType: 'text/markdown',
          extension: 'md',
        }),
      ]}
      renderExpanded={
        streaming
          ? undefined
          : () => (
              <div className="px-4 py-2 text-sm">
                <Markdown>{body}</Markdown>
              </div>
            )
      }
    >
      <ArtifactWell className="bg-panel">
        <div
          ref={scrollRef}
          className="max-h-80 overflow-auto px-4 py-2 text-sm"
        >
          {body.trim() === '' && !streaming ? (
            <p className="py-1 text-[13px] text-gray-11">{t('Empty')}</p>
          ) : (
            <Markdown isAnimating={streaming}>{body}</Markdown>
          )}
        </div>
      </ArtifactWell>
    </ArtifactCard>
  );
}
