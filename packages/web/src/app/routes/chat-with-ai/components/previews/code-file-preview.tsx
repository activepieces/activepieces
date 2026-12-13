import { t } from 'i18next';
import { Code2 } from 'lucide-react';

import { CodeBlockCode } from '@/components/prompt-kit/code-block';
import { cn } from '@/lib/utils';

import { cardMeta } from '../chat-ui/card-meta';

import { ArtifactCard, artifactActions, ArtifactWell } from './artifact-card';
import { previewUtils } from './preview-utils';

export function CodeFilePreview({
  code,
  language,
  label,
  fileName = 'snippet',
  defaultOpen,
}: {
  code: string;
  language: string;
  label?: string;
  fileName?: string;
  defaultOpen?: boolean;
}) {
  const languageName = previewUtils.languageLabel(language);
  const lines = previewUtils.countLines(code);
  const isEmpty = lines === 0;
  const size = isEmpty
    ? undefined
    : t('{lines, plural, =1 {# line} other {# lines}}', { lines });

  return (
    <ArtifactCard
      defaultOpen={defaultOpen}
      icon={Code2}
      title={label ?? languageName ?? t('Code')}
      meta={cardMeta.join([label ? languageName : undefined, size])}
      actions={
        isEmpty
          ? []
          : [
              artifactActions.copy(code),
              artifactActions.download({
                fileName,
                text: code,
                extension: previewUtils.languageToExtension(language),
              }),
            ]
      }
      renderExpanded={
        isEmpty
          ? undefined
          : () => (
              <ArtifactWell>
                <CodeBlockCode
                  code={code}
                  language={language}
                  className={WRAP_CLASS}
                />
              </ArtifactWell>
            )
      }
    >
      <ArtifactWell>
        {isEmpty ? (
          <p className="px-4 py-3 text-[13px] text-gray-11">{t('Empty')}</p>
        ) : (
          <CodeBlockCode
            code={code}
            language={language}
            className={cn('max-h-108 overflow-y-auto', WRAP_CLASS)}
          />
        )}
      </ArtifactWell>
    </ArtifactCard>
  );
}

const WRAP_CLASS =
  'text-[13px] [&_pre]:break-words [&_pre]:whitespace-pre-wrap';
