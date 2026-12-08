/// <reference types="vitest/globals" />

import { FilesService } from '@activepieces/pieces-framework';
import { Attachment } from 'mailparser';
import { convertAttachment, parseRawMessage } from '../src/lib/common/data';

describe('parseRawMessage', () => {
  it('decodes 8-bit text and attachments in their declared character set', async () => {
    const parsed = await parseRawMessage(RAW_LATIN1_EMAIL);

    expect(parsed.text?.trim()).toBe('Café crème, Müller');
    expect(parsed.attachments[0].content.equals(LATIN1_CSV)).toBe(true);
  });

  it('returns headers as a plain object that survives JSON', async () => {
    const parsed = await parseRawMessage(RAW_LATIN1_EMAIL);

    expect(JSON.parse(JSON.stringify(parsed.headers))['x-ticket-id']).toBe('TCK-77');
  });
});

describe('convertAttachment', () => {
  it('fails when saving an attachment fails, so the check is retried', async () => {
    const files: FilesService = {
      write: async () => {
        throw new Error('storage unavailable');
      },
    };

    await expect(convertAttachment([attachment()], files)).rejects.toThrow('storage unavailable');
  });

  it('keeps an attachment that is too large to save, with the reason, instead of failing', async () => {
    const files: FilesService = {
      write: async () => {
        throw Object.assign(new Error('{"message":"File size is larger than maximum supported size"}'), {
          name: 'FileSizeError',
        });
      },
    };

    const [converted] = await convertAttachment([attachment()], files);

    expect(converted).toMatchObject({ fileName: 'big.pdf', data: null });
    expect(converted.error).toContain('File size is larger than maximum supported size');
  });
});

function attachment(): Attachment {
  return {
    type: 'attachment',
    filename: 'big.pdf',
    contentType: 'application/pdf',
    contentDisposition: 'attachment',
    size: 3,
    content: Buffer.from('pdf'),
    headers: new Map(),
    headerLines: [],
    checksum: '',
    related: false,
  };
}

const LATIN1_CSV = Buffer.from('name,city\r\nMüller,Zürich\r\n', 'latin1');

const RAW_LATIN1_EMAIL = Buffer.concat([
  Buffer.from(
    [
      'From: a@example.com',
      'To: me@example.com',
      'Subject: Latin-1',
      'X-Ticket-Id: TCK-77',
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="b"',
      '',
      '--b',
      'Content-Type: text/plain; charset=ISO-8859-1',
      'Content-Transfer-Encoding: 8bit',
      '',
      '',
    ].join('\r\n')
  ),
  Buffer.from('Café crème, Müller\r\n', 'latin1'),
  Buffer.from(
    [
      '--b',
      'Content-Type: text/csv; charset=ISO-8859-1; name="pt.csv"',
      'Content-Disposition: attachment; filename="pt.csv"',
      'Content-Transfer-Encoding: 8bit',
      '',
      '',
    ].join('\r\n')
  ),
  LATIN1_CSV,
  Buffer.from('\r\n--b--\r\n'),
]).toString('base64');
