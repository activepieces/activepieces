import { FileProducedEvent } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { ChevronDown, FileIcon } from 'lucide-react';
import { ReactElement, useMemo, useState } from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

import { cardMeta } from './chat-ui/card-meta';
import { ImageArtifact } from './generated-image-card';
import {
  ArtifactCard,
  artifactActions,
  ArtifactWell,
} from './previews/artifact-card';
import { CodeFilePreview } from './previews/code-file-preview';
import { DocumentPreview } from './previews/document-preview';
import { HtmlArtifact } from './previews/html-artifact';
import { JsonPreview } from './previews/json-preview';
import { previewUtils } from './previews/preview-utils';
import { SpreadsheetPreview } from './previews/spreadsheet-preview';

const MAX_PREVIEW_BYTES = 2 * 1024 * 1024;

export function ProducedFiles({ files }: { files: FileProducedEvent[] }) {
  const [open, setOpen] = useState(true);
  if (files.length === 1) return <ProducedFileCard file={files[0]} />;
  const names = files.map((file) => file.title ?? file.fileName).join(', ');
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full min-w-0 items-center gap-2 text-start text-sm text-gray-11 transition-colors duration-(--dur-micro) ease-[ease] hover:text-gray-12"
      >
        <FileIcon aria-hidden className="size-4 shrink-0" />
        <span className="shrink-0">
          {t('{count, plural, =1 {# file} other {# files}}', {
            count: files.length,
          })}
        </span>
        {!open && <span className="min-w-0 truncate text-gray-9">{names}</span>}
        <ChevronDown
          aria-hidden
          className={cn(
            'size-3.5 shrink-0 opacity-60 transition-transform duration-(--dur-base) ease-(--ease-ap-out) motion-reduce:transition-none',
            open && 'rotate-180',
          )}
        />
      </button>
      {open && (
        <div className="mt-1">
          {files.map((file, index) => (
            <ProducedFileCard
              key={file.fileId}
              file={file}
              defaultOpen={index === 0}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function ProducedFileCard({
  file,
  defaultOpen = true,
}: {
  file: FileProducedEvent;
  defaultOpen?: boolean;
}) {
  const kind = previewUtils.detectFileKind(file.mediaType, file.fileName);
  const canPreview =
    kind !== 'image' && kind !== 'binary' && file.byteSize <= MAX_PREVIEW_BYTES;
  const label = file.title ?? file.fileName;
  const size = previewUtils.formatBytes(file.byteSize);

  const {
    data: content,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['chat-produced-file', file.fileId],
    queryFn: async () => {
      const response = await fetch(file.url);
      if (!response.ok) throw new Error('Failed to load file');
      return response.text();
    },
    enabled: canPreview,
    staleTime: Infinity,
    retry: 1,
  });

  if (kind === 'image') {
    return (
      <ImageArtifact
        url={file.url}
        title={label}
        size={size}
        fileName={file.fileName}
        defaultOpen={defaultOpen}
      />
    );
  }

  const downloadOnly = (
    <ArtifactCard
      icon={FileIcon}
      title={label}
      meta={cardMeta.join([fileTypeLabel(file), size])}
      actions={[artifactActions.downloadUrl(file.url, file.fileName)]}
    />
  );

  if (!canPreview || isError) return downloadOnly;

  if (isLoading || content === undefined) {
    return (
      <ArtifactCard
        icon={FileIcon}
        title={label}
        meta={cardMeta.join([fileTypeLabel(file), size])}
        defaultOpen={defaultOpen}
      >
        <ArtifactWell>
          <Skeleton className="h-32 w-full rounded-none motion-reduce:animate-none" />
        </ArtifactWell>
      </ArtifactCard>
    );
  }

  return (
    <FilePreview
      file={file}
      kind={kind}
      content={content}
      label={label}
      defaultOpen={defaultOpen}
      fallback={downloadOnly}
    />
  );
}

function FilePreview({
  file,
  kind,
  content,
  label,
  defaultOpen,
  fallback,
}: {
  file: FileProducedEvent;
  kind: ReturnType<typeof previewUtils.detectFileKind>;
  content: string;
  label: string;
  defaultOpen: boolean;
  fallback: ReactElement;
}) {
  const fileName = previewUtils.baseFileName(file.fileName);
  const shared = { label, fileName, defaultOpen };
  switch (kind) {
    case 'csv':
      return (
        <CsvFilePreview content={content} fallback={fallback} {...shared} />
      );
    case 'json':
      return (
        <JsonFilePreview content={content} fallback={fallback} {...shared} />
      );
    case 'html':
      return <HtmlArtifact html={content} {...shared} />;
    case 'code':
      return (
        <CodeFilePreview
          code={content}
          language={previewUtils.fileExtension(file.fileName)}
          {...shared}
        />
      );
    case 'markdown':
    case 'text':
      return <DocumentPreview markdown={content} {...shared} />;
    default:
      return fallback;
  }
}

function CsvFilePreview({ content, fallback, ...shared }: ParsedPreviewProps) {
  const table = useMemo(() => previewUtils.parseCsv(content), [content]);
  return table ? (
    <SpreadsheetPreview table={table} kindLabel={t('CSV')} {...shared} />
  ) : (
    fallback
  );
}

function JsonFilePreview({ content, fallback, ...shared }: ParsedPreviewProps) {
  const parsed = useMemo(() => previewUtils.parseJsonSafe(content), [content]);
  return parsed.ok ? (
    <JsonPreview data={parsed.value} kindLabel={t('JSON')} {...shared} />
  ) : (
    fallback
  );
}

function fileTypeLabel(file: FileProducedEvent): string | undefined {
  const ext = previewUtils.fileExtension(file.fileName);
  return ext ? ext.toUpperCase() : undefined;
}

type ParsedPreviewProps = {
  content: string;
  fallback: ReactElement;
  label: string;
  fileName: string;
  defaultOpen: boolean;
};
