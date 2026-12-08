import { t } from 'i18next';
import React from 'react';
import { Components } from 'react-markdown';

import {
  INITIAL_COMPONENTS,
  extractLanguage,
} from '@/components/prompt-kit/markdown';

import { CodeFilePreview } from './code-file-preview';
import { DocumentPreview } from './document-preview';
import { EmailPreview } from './email-preview';
import { HtmlArtifact } from './html-artifact';
import { JsonPreview } from './json-preview';
import { previewUtils, HastNode } from './preview-utils';
import { SpreadsheetPreview } from './spreadsheet-preview';
import { SvgPreview } from './svg-preview';

const DefaultCode = INITIAL_COMPONENTS.code as
  | React.ComponentType<MarkdownCodeProps>
  | undefined;
const DefaultTable = INITIAL_COMPONENTS.table as
  | React.ComponentType<MarkdownTableProps>
  | undefined;

function isInlineCode(node: HastNode | undefined): boolean {
  const position = node?.position;
  return !position || position.start.line === position.end.line;
}

function PreviewCode({ streaming = false, ...props }: PreviewCodeProps) {
  const { className, children, node } = props;

  if (isInlineCode(node) || !DefaultCode) {
    return DefaultCode ? <DefaultCode {...props} /> : <code>{children}</code>;
  }

  const language = extractLanguage(className);
  const code = typeof children === 'string' ? children : String(children ?? '');
  const fallback = previewUtils.isShortSnippet(code) ? (
    <DefaultCode {...props} />
  ) : (
    <CodeFilePreview code={code} language={language} />
  );
  const kind = previewUtils.detectPreviewKind(language, code);

  switch (kind) {
    case 'html':
      return <HtmlArtifact html={code} />;
    case 'svg':
      return <SvgPreview svg={code} streaming={streaming} />;
    case 'email':
      return <EmailPreview content={code} />;
    case 'csv': {
      const table = previewUtils.parseCsv(code);
      return table ? (
        <SpreadsheetPreview table={table} label={t('CSV')} />
      ) : (
        fallback
      );
    }
    case 'json': {
      const parsed = previewUtils.parseJsonSafe(code);
      return parsed.ok ? <JsonPreview data={parsed.value} /> : fallback;
    }
    case 'markdown':
      return <DocumentPreview markdown={code} />;
    default:
      return fallback;
  }
}

function PreviewTable(props: MarkdownTableProps) {
  const table = previewUtils.extractTableFromNode(props.node);
  if (table && table.headers.length > 0) {
    return <SpreadsheetPreview table={table} />;
  }
  if (!DefaultTable) {
    return <table>{props.children}</table>;
  }
  return <DefaultTable {...props} />;
}

export const markdownPreviewComponents: Partial<Components> = {
  ...INITIAL_COMPONENTS,
  code: PreviewCode as Components['code'],
  table: PreviewTable as Components['table'],
};

export const streamingPreviewComponents: Partial<Components> = {
  ...markdownPreviewComponents,
  code: ((props: MarkdownCodeProps) => (
    <PreviewCode {...props} streaming />
  )) as Components['code'],
};

type MarkdownCodeProps = {
  className?: string;
  children?: React.ReactNode;
  node?: HastNode;
};

type PreviewCodeProps = MarkdownCodeProps & { streaming?: boolean };

type MarkdownTableProps = {
  children?: React.ReactNode;
  node?: HastNode;
};
