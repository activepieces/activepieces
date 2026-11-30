import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import { HttpError } from '@activepieces/pieces-common';
import { extractaHelpers } from '../src/lib/common/client';
import { extractaWebhook } from '../src/lib/common/webhook';

function sign({ secret, result }: { secret: string; result: unknown }): string {
  return crypto.createHmac('sha256', secret).update(JSON.stringify(result)).digest('base64');
}

describe('validateFieldList', () => {
  it('accepts nested fields and defaults type to string', () => {
    const fields = extractaHelpers.validateFieldList({
      value: [
        { key: 'name', description: 'Name' },
        { key: 'items', description: 'Items', type: 'array', items: { type: 'object', properties: [{ key: 'sku', description: 'SKU' }] } },
        { key: 'tags', description: 'Tags', type: 'array', items: { type: 'string', example: 'a' } },
      ],
      path: 'fields',
      depth: 1,
    });
    expect(fields[0]).toEqual({ key: 'name', description: 'Name', type: 'string' });
    expect(fields[1].items?.properties?.[0].key).toBe('sku');
    expect(fields[2].items).toEqual({ type: 'string', example: 'a' });
  });

  it('parses a JSON string', () => {
    expect(extractaHelpers.validateFieldList({ value: '[{"key":"a","description":"b"}]', path: 'fields', depth: 1 })).toHaveLength(1);
  });

  it('passes through types and object fields without properties like main did', () => {
    expect(extractaHelpers.validateFieldList({ value: [{ key: 'a', type: 'number' }], path: 'fields', depth: 1 })[0].type).toBe('number');
    expect(extractaHelpers.validateFieldList({ value: [{ key: 'o', type: 'object' }], path: 'fields', depth: 1 })[0]).toEqual({ key: 'o', description: '', type: 'object' });
  });

  it('rejects empty, duplicate, bad type and missing nested definitions', () => {
    expect(() => extractaHelpers.validateFieldList({ value: [], path: 'fields', depth: 1 })).toThrow('non-empty');
    expect(() => extractaHelpers.validateFieldList({ value: [{ key: 'a' }, { key: 'a' }], path: 'fields', depth: 1 })).toThrow('duplicate keys: a');
    expect(() => extractaHelpers.validateFieldList({ value: [{ key: 'a', type: 'array' }], path: 'fields', depth: 1 })).toThrow('items is required');
    expect(() => extractaHelpers.validateFieldList({ value: '{oops', path: 'fields', depth: 1 })).toThrow('valid JSON');
  });
});

describe('mapError', () => {
  it('uses vendor message or error and survives string and empty bodies', () => {
    const withMessage = new HttpError({}, { status: 400, responseBody: { status: 'error', message: 'Extraction does not exist' } });
    expect(extractaHelpers.mapError({ error: withMessage, operation: 'view extraction', mayHaveApplied: false }).message).toContain('Extraction does not exist');
    const withError = new HttpError({}, { status: 400, responseBody: { error: 'Batch not found' } });
    expect(extractaHelpers.mapError({ error: withError, operation: 'get results', mayHaveApplied: false }).message).toContain('Batch not found');
    const stringBody = new HttpError({}, { status: 500, responseBody: 'Bad gateway' });
    expect(extractaHelpers.mapError({ error: stringBody, operation: 'x', mayHaveApplied: false }).message).toContain('Bad gateway');
    const emptyBody = new HttpError({}, { status: 401, responseBody: undefined });
    expect(extractaHelpers.mapError({ error: emptyBody, operation: 'x', mayHaveApplied: false }).message).toContain('API key');
    const notFound = new HttpError({}, { status: 404, responseBody: { message: 'Not found' } });
    expect(extractaHelpers.mapError({ error: notFound, operation: 'x', mayHaveApplied: false }).message).toBe('Extracta.ai x failed with status 404: Not found');
  });

  it('warns that a write may have applied on transport errors', () => {
    expect(extractaHelpers.mapError({ error: new Error('timeout'), operation: 'upload file', mayHaveApplied: true }).message).toContain('may still have been applied');
  });
});

describe('mimeTypeFor', () => {
  it('maps extensions to real MIME types', () => {
    expect(extractaHelpers.mimeTypeFor({ filename: 'a.PNG', base64: '' })).toBe('image/png');
    expect(extractaHelpers.mimeTypeFor({ filename: 'a.jpg', base64: '' })).toBe('image/jpeg');
    expect(extractaHelpers.mimeTypeFor({ filename: 'noext', base64: '', extension: 'pdf' })).toBe('application/pdf');
  });

  it('rejects unsupported files', () => {
    expect(() => extractaHelpers.mimeTypeFor({ filename: 'a.exe', base64: '' })).toThrow('does not support');
    expect(() => extractaHelpers.mimeTypeFor({ filename: 'noext', base64: '' })).toThrow('does not support');
  });
});

describe('buildOptions', () => {
  it('requires a page range for specific page processing', () => {
    expect(() => extractaHelpers.buildOptions({ flags: { specificPageProcessing: true } })).toThrow('Page From');
    expect(extractaHelpers.buildOptions({ flags: { specificPageProcessing: true }, pageFrom: 1, pageTo: 3 })).toEqual({
      specificPageProcessing: true,
      specificPageProcessingOptions: { from: 1, to: 3 },
    });
  });
});

describe('flattenBatches', () => {
  it('turns the batches map into a list', () => {
    expect(extractaHelpers.flattenBatches({ b1: { filesNo: 2, status: 'processed', startTime: 1712, origin: 'api' } })).toEqual([
      { batchId: 'b1', filesNo: 2, status: 'processed', startTime: 1712, origin: 'api' },
    ]);
    expect(extractaHelpers.flattenBatches(undefined)).toEqual([]);
  });
});

describe('buildUploadForm', () => {
  it('builds a form-data multipart body with filename and MIME type', () => {
    const form = extractaHelpers.buildUploadForm({
      file: { filename: 'scan.png', base64: Buffer.from('png-bytes').toString('base64') },
      extractionId: 'e1',
      batchId: 'b1',
    });
    const payload = form.getBuffer().toString();
    expect(form.getHeaders()['content-type']).toContain('multipart/form-data; boundary=');
    expect(payload).toContain('name="extractionId"');
    expect(payload).toContain('name="batchId"');
    expect(payload).toContain('name="files"; filename="scan.png"');
    expect(payload).toContain('Content-Type: image/png');
    expect(payload).toContain('png-bytes');
  });
});

describe('webhook signature', () => {
  const result = [
    {
      extractionId: '-P7gaAcjqQCPK_o-Buco',
      batchId: 'kEVylxYb7zoWkyffmLoieypwo',
      fileId: '-P7gaDx6EEE2NT181wTn',
      fileName: 'dummy.pdf',
      status: 'processed',
      documentInfo: { pages: [{ height: 11.6944, pageNumber: 1, unit: 'inch', width: 8.2639 }], totalPages: 1 },
      result: { title: '' },
      url: 'https://storage.googleapis.com/bucket/dummy.pdf?Expires=1&Signature=a%2Bb%3D%3D',
    },
  ];
  const body = { event: 'extraction.processed', result };
  const webhookSecret = 'whsec-test';
  const event = 'extraction.processed';

  it('accepts a delivery signed with the webhook secret over the result list', () => {
    const headers = { 'x-webhook-signature': sign({ secret: webhookSecret, result }) };
    expect(extractaWebhook.handleEvent({ webhookSecret, headers, body, event })).toEqual([result]);
  });

  it('reads the header case-insensitively', () => {
    const headers = { 'X-Webhook-Signature': sign({ secret: webhookSecret, result }) };
    expect(extractaWebhook.handleEvent({ webhookSecret, headers, body, event })).toEqual([result]);
  });

  it('rejects missing, forged and wrong-secret signatures', () => {
    expect(extractaWebhook.handleEvent({ webhookSecret, headers: {}, body, event })).toEqual([]);
    const forged = { 'x-webhook-signature': 'HQZZqMSbQAlbaYmRmgRuSgQz5NU8vhbKvvE0DUR8Mbc=' };
    expect(extractaWebhook.handleEvent({ webhookSecret, headers: forged, body, event })).toEqual([]);
    const wrongSecret = { 'x-webhook-signature': sign({ secret: 'other-secret', result }) };
    expect(extractaWebhook.handleEvent({ webhookSecret, headers: wrongSecret, body, event })).toEqual([]);
    expect(extractaWebhook.handleEvent({ webhookSecret, headers: { 'x-webhook-signature': 'short' }, body, event })).toEqual([]);
  });

  it('rejects other signing variants', () => {
    const hex = { 'x-webhook-signature': crypto.createHmac('sha256', webhookSecret).update(JSON.stringify(result)).digest('hex') };
    expect(extractaWebhook.handleEvent({ webhookSecret, headers: hex, body, event })).toEqual([]);
    const wholeBody = { 'x-webhook-signature': crypto.createHmac('sha256', webhookSecret).update(JSON.stringify(body)).digest('base64') };
    expect(extractaWebhook.handleEvent({ webhookSecret, headers: wholeBody, body, event })).toEqual([]);
  });

  it('rejects every delivery when no secret is set', () => {
    const headers = { 'x-webhook-signature': sign({ secret: webhookSecret, result }) };
    expect(extractaWebhook.handleEvent({ webhookSecret: undefined, headers, body, event })).toEqual([]);
    expect(extractaWebhook.handleEvent({ webhookSecret: '  ', headers, body, event })).toEqual([]);
  });

  it('ignores other events', () => {
    const headers = { 'x-webhook-signature': sign({ secret: webhookSecret, result }) };
    expect(extractaWebhook.handleEvent({ webhookSecret, headers, body, event: 'extraction.failed' })).toEqual([]);
  });
});
