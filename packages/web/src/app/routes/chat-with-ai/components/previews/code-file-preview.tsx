import { t } from 'i18next';
import { Code2 } from 'lucide-react';

import { CopyButton } from '@/components/custom/clipboard/copy-button';
import { DownloadButton } from '@/components/custom/download-button';
import { CodeBlockCode } from '@/components/prompt-kit/code-block';

import { cardMeta } from '../chat-ui/card-meta';

import { ArtifactCard, ArtifactWell } from './artifact-card';
import { previewUtils } from './preview-utils';

export function CodeFilePreview({
  code,
  language,
  label,
  fileName = 'snippet',
}: {
  code: string;
  language: string;
  label?: string;
  fileName?: string;
}) {
  const languageName = previewUtils.languageLabel(language);
  const lines = previewUtils.countLines(code);
  const size = t('{lines, plural, =1 {# line} other {# lines}}', { lines });

  return (
    <ArtifactCard
      icon={Code2}
      title={label ?? languageName ?? t('Code')}
      meta={cardMeta.join([label ? languageName : undefined, size])}
      actions={
        <>
          <CopyButton value={code} variant="ghost" size="icon-sm" />
          <DownloadButton
            fileName={fileName}
            textToDownload={code}
            extension={previewUtils.languageToExtension(language)}
            variant="ghost"
            size="icon-sm"
          />
        </>
      }
    >
      <ArtifactWell>
        {lines === 0 ? (
          <p className="px-4 py-3 text-[13px] text-gray-11">{t('Empty')}</p>
        ) : (
          <CodeBlockCode
            code={code}
            language={language}
            className="max-h-108 overflow-y-auto text-[13px] [&_pre]:break-words [&_pre]:whitespace-pre-wrap"
          />
        )}
      </ArtifactWell>
    </ArtifactCard>
  );
}
