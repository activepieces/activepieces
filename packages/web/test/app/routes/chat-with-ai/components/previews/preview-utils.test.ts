/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';

import {
  HastNode,
  previewUtils,
} from '@/app/routes/chat-with-ai/components/previews/preview-utils';

function cell(tagName: 'th' | 'td', text: string): HastNode {
  return {
    type: 'element',
    tagName,
    children: [{ type: 'text', value: text }],
  };
}

function row(tagName: 'th' | 'td', values: string[]): HastNode {
  return {
    type: 'element',
    tagName: 'tr',
    children: values.map((v) => cell(tagName, v)),
  };
}

const tableNode: HastNode = {
  type: 'element',
  tagName: 'table',
  children: [
    {
      type: 'element',
      tagName: 'thead',
      children: [row('th', ['Name', 'Age'])],
    },
    {
      type: 'element',
      tagName: 'tbody',
      children: [row('td', ['Alice', '30']), row('td', ['Bob', '25'])],
    },
  ],
};

describe('previewUtils.detectPreviewKind', () => {
  it('detects each language to its preview kind', () => {
    expect(previewUtils.detectPreviewKind('html', '<div>')).toBe('html');
    expect(previewUtils.detectPreviewKind('HTM', '<div>')).toBe('html');
    expect(previewUtils.detectPreviewKind('svg', '<svg></svg>')).toBe('svg');
    expect(previewUtils.detectPreviewKind('xml', '<svg></svg>')).toBe('svg');
    expect(previewUtils.detectPreviewKind('xml', '<note></note>')).toBe('code');
    expect(previewUtils.detectPreviewKind('csv', 'a,b')).toBe('csv');
    expect(previewUtils.detectPreviewKind('email', 'Subject: hi')).toBe(
      'email',
    );
    expect(previewUtils.detectPreviewKind('json', '{}')).toBe('json');
    expect(previewUtils.detectPreviewKind('markdown', '# Hi')).toBe('markdown');
    expect(previewUtils.detectPreviewKind('md', '# Hi')).toBe('markdown');
    expect(previewUtils.detectPreviewKind('mermaid', 'graph')).toBe('mermaid');
    expect(previewUtils.detectPreviewKind('python', 'print()')).toBe('code');
    expect(previewUtils.detectPreviewKind('', 'x')).toBe('code');
  });
});

describe('previewUtils.extractTableFromNode', () => {
  it('extracts headers and rows from a hast table node', () => {
    expect(previewUtils.extractTableFromNode(tableNode)).toEqual({
      headers: ['Name', 'Age'],
      rows: [
        ['Alice', '30'],
        ['Bob', '25'],
      ],
    });
  });

  it('returns null when there are no rows', () => {
    expect(
      previewUtils.extractTableFromNode({ type: 'element', tagName: 'div' }),
    ).toBeNull();
  });
});

describe('previewUtils.parseCsv', () => {
  it('parses csv into headers and rows', () => {
    expect(previewUtils.parseCsv('Name,Age\nAlice,30\nBob,25')).toEqual({
      headers: ['Name', 'Age'],
      rows: [
        ['Alice', '30'],
        ['Bob', '25'],
      ],
    });
  });

  it('returns null for empty input', () => {
    expect(previewUtils.parseCsv('   ')).toBeNull();
  });
});

describe('previewUtils.languageToExtension', () => {
  it('maps known languages and falls back safely', () => {
    expect(previewUtils.languageToExtension('typescript')).toBe('ts');
    expect(previewUtils.languageToExtension('python')).toBe('py');
    expect(previewUtils.languageToExtension('zig')).toBe('zig');
    expect(previewUtils.languageToExtension('not a lang!')).toBe('txt');
  });
});

describe('previewUtils csv/tsv builders', () => {
  it('builds csv and tsv from table data', () => {
    const table = { headers: ['A', 'B'], rows: [['1', '2']] };
    expect(previewUtils.buildCsv(table)).toBe('A,B\r\n1,2');
    expect(previewUtils.buildTsv(table)).toBe('A\tB\n1\t2');
  });
});

describe('previewUtils.parseJsonSafe', () => {
  it('returns parsed value or failure', () => {
    expect(previewUtils.parseJsonSafe('{"a":1}')).toEqual({
      ok: true,
      value: { a: 1 },
    });
    expect(previewUtils.parseJsonSafe('{bad}')).toEqual({ ok: false });
  });
});

describe('previewUtils.detectFileKind', () => {
  it('detects by media type', () => {
    expect(previewUtils.detectFileKind('image/png', 'a.png')).toBe('image');
    expect(previewUtils.detectFileKind('image/svg+xml', 'a.svg')).toBe('image');
    expect(previewUtils.detectFileKind('text/html', 'a.html')).toBe('html');
    expect(previewUtils.detectFileKind('text/csv', 'a.csv')).toBe('csv');
    expect(
      previewUtils.detectFileKind('text/tab-separated-values', 'a.tsv'),
    ).toBe('csv');
    expect(previewUtils.detectFileKind('application/json', 'a.json')).toBe(
      'json',
    );
    expect(previewUtils.detectFileKind('text/markdown', 'a.md')).toBe(
      'markdown',
    );
    expect(previewUtils.detectFileKind('text/plain', 'a.txt')).toBe('text');
    expect(previewUtils.detectFileKind('application/pdf', 'a.pdf')).toBe(
      'binary',
    );
  });

  it('falls back to the file extension when media type is generic', () => {
    const octet = 'application/octet-stream';
    expect(previewUtils.detectFileKind(octet, 'report.csv')).toBe('csv');
    expect(previewUtils.detectFileKind(octet, 'page.html')).toBe('html');
    expect(previewUtils.detectFileKind(octet, 'data.json')).toBe('json');
    expect(previewUtils.detectFileKind(octet, 'notes.md')).toBe('markdown');
    expect(previewUtils.detectFileKind(octet, 'archive.zip')).toBe('binary');
  });
});

describe('previewUtils.isLikelyDocument', () => {
  it('treats a titled multi-section article as a document', () => {
    const article = `# Donald Trump\n\n## Early life\n\n${'x'.repeat(
      400,
    )}\n\n## Career\n\nmore text`;
    expect(previewUtils.isLikelyDocument(article)).toBe(true);
  });

  it('does not treat short or non-titled replies as documents', () => {
    expect(previewUtils.isLikelyDocument('Sure, here is the answer.')).toBe(
      false,
    );
    expect(previewUtils.isLikelyDocument('# Hi\n\njust a line')).toBe(false);
    expect(
      previewUtils.isLikelyDocument(
        `Here are your flows:\n\n## Section\n${'y'.repeat(500)}`,
      ),
    ).toBe(false);
  });
});

describe('previewUtils.baseFileName', () => {
  it('strips the extension', () => {
    expect(previewUtils.baseFileName('Q3-report.csv')).toBe('Q3-report');
    expect(previewUtils.baseFileName('my.file.name.json')).toBe('my.file.name');
    expect(previewUtils.baseFileName('noext')).toBe('noext');
  });
});

describe('previewUtils.numericColumns', () => {
  it('right-aligns only columns where every filled cell is a number', () => {
    const table = {
      headers: ['Name', 'Value', 'Share', 'Zip'],
      rows: [
        ['Ana Lima', '$12,000', '12%', '02139'],
        ['Ben Ortiz', '', '8.5%', 'N/A'],
        ['Chloé Martin', '-4.2k', '0', '10001'],
      ],
    };
    expect(previewUtils.numericColumns(table)).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it('keeps a column with no filled cells left-aligned', () => {
    expect(
      previewUtils.numericColumns({ headers: ['Notes'], rows: [['']] }),
    ).toEqual([false]);
  });
});

describe('previewUtils.countLines', () => {
  it('ignores the trailing newline a code fence leaves', () => {
    expect(previewUtils.countLines('import csv\n\nprint(1)\n')).toBe(3);
    expect(previewUtils.countLines('\n')).toBe(0);
  });
});

describe('previewUtils.jsonToTable', () => {
  it('turns a list of flat records into a table', () => {
    expect(
      previewUtils.jsonToTable([
        { name: 'Acme', score: 92 },
        { name: 'Globex', owner: null },
      ]),
    ).toEqual({
      headers: ['name', 'score', 'owner'],
      rows: [
        ['Acme', '92', ''],
        ['Globex', '', ''],
      ],
    });
  });

  it('leaves a field empty when only another record has it', () => {
    expect(
      previewUtils.jsonToTable([{ name: 'Ana' }, { constructor: 'Builder' }])
        ?.rows,
    ).toEqual([
      ['Ana', ''],
      ['', 'Builder'],
    ]);
  });

  it('keeps nested or non-list data as a tree', () => {
    expect(previewUtils.jsonToTable([{ a: { b: 1 } }])).toBeNull();
    expect(previewUtils.jsonToTable({ a: 1 })).toBeNull();
    expect(previewUtils.jsonToTable([])).toBeNull();
    expect(previewUtils.jsonToTable([1, 2])).toBeNull();
  });
});

describe('previewUtils.isShortSnippet', () => {
  it('keeps code of 3 lines or fewer plain, with or without a language', () => {
    expect(previewUtils.isShortSnippet('npm run dev')).toBe(true);
    expect(previewUtils.isShortSnippet('a\nb\nc')).toBe(true);
    expect(previewUtils.isShortSnippet('a\nb\nc\nd')).toBe(false);
    expect(previewUtils.isShortSnippet('npm i x')).toBe(true);
  });
});

describe('previewUtils.parseEmail', () => {
  it('reads subject and recipient in any order and keeps the body as written', () => {
    const email = previewUtils.parseEmail(
      '**To:** sales@northwind.com\n**Subject:** Weekly leads: 6 new\n\nHi team,\n\nThanks,\nAna',
    );
    expect(email).toEqual({
      subject: 'Weekly leads: 6 new',
      to: 'sales@northwind.com',
      body: 'Hi team,\n\nThanks,\nAna',
    });
  });

  it('reads the subject past other email headers', () => {
    const email = previewUtils.parseEmail(
      'From: alice@example.com\nTo: bob@example.com\nSubject: Hello\n\nHi Bob',
    );
    expect(email).toEqual({
      subject: 'Hello',
      to: 'bob@example.com',
      body: 'Hi Bob',
    });
  });

  it('has no subject when the subject header is empty', () => {
    expect(previewUtils.parseEmail('**Subject:**\n\nHi').subject).toBeNull();
  });

  it('keeps a body line that only looks like a header after the body starts', () => {
    const email = previewUtils.parseEmail('Hi team,\nSubject: see below');
    expect(email.subject).toBeNull();
    expect(email.body).toBe('Hi team,\nSubject: see below');
  });
});

describe('previewUtils.splitDocument', () => {
  it('lifts the first heading into the title and counts sections', () => {
    const doc = previewUtils.splitDocument(
      '# Pipeline **notes**\n\n## Highlights\n- one\n\n## Risks\n1. two',
    );
    expect(doc.title).toBe('Pipeline notes');
    expect(doc.body.startsWith('## Highlights')).toBe(true);
    expect(doc.sections).toBe(2);
  });

  it('keeps underscores inside words in the title', () => {
    expect(previewUtils.splitDocument('# _API_KEY_ setup\n\nBody').title).toBe(
      'API_KEY setup',
    );
  });
});

describe('previewUtils.htmlTitle', () => {
  it('prefers the page title, then the first h1, without tags', () => {
    expect(
      previewUtils.htmlTitle('<title> Weekly  report </title><h1>Other</h1>'),
    ).toBe('Weekly report');
    expect(
      previewUtils.htmlTitle('<h1 class="x">Weekly <em>pipeline</em></h1>'),
    ).toBe('Weekly pipeline');
    expect(previewUtils.htmlTitle('<p>No title</p>')).toBeNull();
  });

  it('shows entities as the characters they stand for', () => {
    expect(
      previewUtils.htmlTitle('<title>Q3 &amp; Q4 &mdash; plan</title>'),
    ).toBe('Q3 & Q4 — plan');
  });
});

describe('previewUtils.isRenderableSvg', () => {
  it('accepts a complete svg and rejects a cut-off one', () => {
    expect(
      previewUtils.isRenderableSvg(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>',
      ),
    ).toBe(true);
    expect(
      previewUtils.isRenderableSvg(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="',
      ),
    ).toBe(false);
    expect(previewUtils.isRenderableSvg('<div>not an image</div>')).toBe(false);
    expect(
      previewUtils.isRenderableSvg(
        '<svg viewBox="0 0 10 10"><text>R&D</text><path d="M0 0"></svg>',
      ),
    ).toBe(true);
  });
});

describe('previewUtils.detectFileKind for code files', () => {
  it('opens a produced Python file as code, not as a download-only file', () => {
    expect(
      previewUtils.detectFileKind('text/x-python', 'pipeline_total.py'),
    ).toBe('code');
    expect(
      previewUtils.detectFileKind('application/octet-stream', 'q.sql'),
    ).toBe('code');
  });
});

describe('previewUtils.imageCardWidth', () => {
  it('caps a wide image at 480 so it never leaves side space', () => {
    expect(previewUtils.imageCardWidth({ width: 1024, height: 640 })).toBe(480);
  });

  it('narrows the card to a tall image shown 480 high', () => {
    expect(previewUtils.imageCardWidth({ width: 768, height: 1024 })).toBe(394);
  });

  it('keeps a small or very tall image at 320 so the header fits', () => {
    expect(previewUtils.imageCardWidth({ width: 100, height: 100 })).toBe(320);
    expect(previewUtils.imageCardWidth({ width: 300, height: 2000 })).toBe(320);
  });

  it('uses the widest card until the image size is known', () => {
    expect(previewUtils.imageCardWidth(null)).toBe(480);
  });
});
