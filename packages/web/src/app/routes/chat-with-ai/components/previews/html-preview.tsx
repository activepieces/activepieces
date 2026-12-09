import { t } from 'i18next';
import { Code2, ExternalLink, FileCode2, Eye } from 'lucide-react';
import { CSSProperties, useEffect, useRef, useState } from 'react';

import { CopyButton } from '@/components/custom/clipboard/copy-button';
import { DownloadButton } from '@/components/custom/download-button';
import { CodeBlockCode } from '@/components/prompt-kit/code-block';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

import { lockedHtmlPage } from './locked-html-page';
import { PreviewCard, PreviewIconButton } from './preview-card';

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}

export function HtmlFrame({
  html,
  className,
  style,
}: {
  html: string;
  className?: string;
  style?: CSSProperties;
}) {
  const stableHtml = useDebouncedValue(html, 250);
  return (
    <iframe
      title={t('HTML preview')}
      sandbox=""
      srcDoc={stableHtml}
      className={className ?? 'h-[360px] w-full border-0 bg-white'}
      style={style}
    />
  );
}

export function useOpenHtmlInNewTab(html: string): () => void {
  const blobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    };
  }, []);

  return () => {
    if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    const blob = new Blob([lockedHtmlPage(html, t('HTML preview'))], {
      type: 'text/html',
    });
    blobUrlRef.current = URL.createObjectURL(blob);
    window.open(blobUrlRef.current, '_blank', 'noopener,noreferrer');
  };
}

export function HtmlPreview({
  html,
  label,
  fileName = 'template',
}: {
  html: string;
  label?: string;
  fileName?: string;
}) {
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const openInNewTab = useOpenHtmlInNewTab(html);

  const actions = (
    <>
      <PreviewIconButton
        icon={ExternalLink}
        label={t('Open in new tab')}
        onClick={openInNewTab}
      />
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
  );

  return (
    <PreviewCard
      icon={FileCode2}
      label={label ?? t('HTML template')}
      actions={actions}
      toolbar={
        <div className="border-b border-gray-6 px-3 py-2">
          <Tabs
            value={tab}
            onValueChange={(v) => setTab(v as 'preview' | 'code')}
          >
            <TabsList size="sm">
              <TabsTrigger value="preview" size="sm" className="gap-1.5">
                <Eye className="size-3.5" />
                {t('Preview')}
              </TabsTrigger>
              <TabsTrigger value="code" size="sm" className="gap-1.5">
                <Code2 className="size-3.5" />
                {t('Code')}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      }
      renderExpanded={() => (
        <HtmlFrame html={html} className="h-full w-full border-0 bg-white" />
      )}
    >
      {tab === 'preview' ? (
        <HtmlFrame html={html} />
      ) : (
        <CodeBlockCode code={html} language="html" className="max-h-[360px]" />
      )}
    </PreviewCard>
  );
}
