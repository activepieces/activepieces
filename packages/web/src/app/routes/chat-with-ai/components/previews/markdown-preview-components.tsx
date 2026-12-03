import React from 'react';
import { Components } from 'react-markdown';

import {
  INITIAL_COMPONENTS,
  extractLanguage,
} from '@/components/prompt-kit/markdown';
import { markdownTextUtils } from '@/components/prompt-kit/markdown-text-utils';
import { adminPageUtils } from '@/features/chat/lib/admin-pages';

import { LinkRow } from '../chat-ui/link-row';

import { CodeFilePreview } from './code-file-preview';
import { DocumentPreview } from './document-preview';
import { EmailPreview } from './email-preview';
import { HtmlPreview } from './html-preview';
import { JsonPreview } from './json-preview';
import { previewUtils, HastNode } from './preview-utils';
import { SpreadsheetPreview } from './spreadsheet-preview';
import { SvgPreview } from './svg-preview';

const DefaultCode = INITIAL_COMPONENTS.code as
  | React.ComponentType<MarkdownCodeProps>
  | undefined;
const DefaultParagraph = INITIAL_COMPONENTS.p as
  | React.ComponentType<MarkdownParagraphProps>
  | undefined;
const DefaultTable = INITIAL_COMPONENTS.table as
  | React.ComponentType<MarkdownTableProps>
  | undefined;

function isInlineCode(node: HastNode | undefined): boolean {
  const position = node?.position;
  return !position || position.start.line === position.end.line;
}

function PreviewCode(props: MarkdownCodeProps) {
  const { className, children, node } = props;

  if (isInlineCode(node) || !DefaultCode) {
    return DefaultCode ? <DefaultCode {...props} /> : <code>{children}</code>;
  }

  const language = extractLanguage(className);
  const code = typeof children === 'string' ? children : String(children ?? '');
  const fallback = <DefaultCode {...props} />;
  const kind = previewUtils.detectPreviewKind(language, code);

  switch (kind) {
    case 'html':
      return <HtmlPreview html={code} />;
    case 'svg':
      return <SvgPreview svg={code} />;
    case 'email':
      return <EmailPreview content={code} />;
    case 'csv': {
      const table = previewUtils.parseCsv(code);
      return table ? <SpreadsheetPreview table={table} /> : fallback;
    }
    case 'json': {
      const parsed = previewUtils.parseJsonSafe(code);
      return parsed.ok ? <JsonPreview data={parsed.value} /> : fallback;
    }
    case 'markdown':
      return <DocumentPreview markdown={code} />;
    default:
      return <CodeFilePreview code={code} language={language} />;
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

function adminLinkRoute(node: LinkNode | undefined): string | null {
  const significant =
    node?.children?.filter((c) => !(c.type === 'text' && !c.value?.trim())) ??
    [];
  if (significant.length !== 1) return null;
  const [only] = significant;
  const href = only.properties?.href;
  if (only.tagName !== 'a' || typeof href !== 'string') return null;
  const link = markdownTextUtils.classifyLink({
    href,
    origin: window.location.origin,
  });
  return link.kind === 'app' && adminPageUtils.match(link.route) !== null
    ? link.route
    : null;
}

function PreviewParagraph(props: MarkdownParagraphProps) {
  const route = adminLinkRoute(props.node);
  if (route !== null) return <LinkRow route={route} />;
  return DefaultParagraph ? (
    <DefaultParagraph {...props} />
  ) : (
    <p>{props.children}</p>
  );
}

export const markdownPreviewComponents: Partial<Components> = {
  ...INITIAL_COMPONENTS,
  p: PreviewParagraph as Components['p'],
  code: PreviewCode as Components['code'],
  table: PreviewTable as Components['table'],
};

type MarkdownCodeProps = {
  className?: string;
  children?: React.ReactNode;
  node?: HastNode;
};

type LinkNode = {
  children?: Array<{
    type: string;
    tagName?: string;
    value?: string;
    properties?: { href?: unknown };
  }>;
};

type MarkdownParagraphProps = {
  children?: React.ReactNode;
  node?: LinkNode;
};

type MarkdownTableProps = {
  children?: React.ReactNode;
  node?: HastNode;
};
