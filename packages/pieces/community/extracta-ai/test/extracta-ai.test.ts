import crypto from 'crypto';
import { describe, expect, it, vi } from 'vitest';
import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { extractaApi, extractaHelpers } from '../src/lib/common/client';
import { Store } from '@activepieces/pieces-framework';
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

  it('accepts a delivery signed with the webhook secret over the result list', async () => {
    const headers = { 'x-webhook-signature': sign({ secret: webhookSecret, result }) };
    expect(await extractaWebhook.handleEvent({ store: memoryStore(), webhookSecret, headers, body, event })).toEqual(withKeys(result));
  });

  it('starts no run for a delivery repeated within 15 minutes, and runs only the new files of a mixed one', async () => {
    const store = memoryStore();
    const headers = { 'x-webhook-signature': sign({ secret: webhookSecret, result }) };
    expect(await extractaWebhook.handleEvent({ store, webhookSecret, headers, body, event })).toEqual(withKeys(result));
    expect(await extractaWebhook.handleEvent({ store, webhookSecret, headers, body, event })).toEqual([]);
    const newFile = { ...result[0], fileId: 'file-new', fileName: 'new.pdf' };
    const mixed = [result[0], newFile];
    const mixedHeaders = { 'x-webhook-signature': sign({ secret: webhookSecret, result: mixed }) };
    expect(await extractaWebhook.handleEvent({ store, webhookSecret, headers: mixedHeaders, body: { event, result: mixed }, event })).toEqual(withKeys([newFile]));
  });

  it('runs a file again once it changes status or after 15 minutes', async () => {
    const store = memoryStore();
    const headers = { 'x-webhook-signature': sign({ secret: webhookSecret, result }) };
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    expect(await extractaWebhook.handleEvent({ store, webhookSecret, headers, body, event })).toEqual(withKeys(result));
    const failed = [{ ...result[0], status: 'failed' }];
    const failedHeaders = { 'x-webhook-signature': sign({ secret: webhookSecret, result: failed }) };
    expect(await extractaWebhook.handleEvent({ store, webhookSecret, headers: failedHeaders, body: { event, result: failed }, event })).toEqual(withKeys(failed));
    now.mockReturnValue(1_000_000 + 15 * 60 * 1000);
    expect(await extractaWebhook.handleEvent({ store, webhookSecret, headers, body, event })).toEqual(withKeys(result));
    now.mockRestore();
  });

  it('keeps both batches marked when two deliveries are handled at the same time', async () => {
    const store = memoryStore();
    const batchB = [{ ...result[0], batchId: 'batch-other', fileId: 'file-other' }];
    const headersA = { 'x-webhook-signature': sign({ secret: webhookSecret, result }) };
    const headersB = { 'x-webhook-signature': sign({ secret: webhookSecret, result: batchB }) };
    await Promise.all([
      extractaWebhook.handleEvent({ store, webhookSecret, headers: headersA, body, event }),
      extractaWebhook.handleEvent({ store, webhookSecret, headers: headersB, body: { event, result: batchB }, event }),
    ]);
    expect(await extractaWebhook.handleEvent({ store, webhookSecret, headers: headersA, body, event })).toEqual([]);
    expect(await extractaWebhook.handleEvent({ store, webhookSecret, headers: headersB, body: { event, result: batchB }, event })).toEqual([]);
  });

  it('dedupes a single-object result and an entry without a file ID', async () => {
    const store = memoryStore();
    const single = result[0];
    const singleHeaders = { 'x-webhook-signature': sign({ secret: webhookSecret, result: single }) };
    const first = await extractaWebhook.handleEvent({ store, webhookSecret, headers: singleHeaders, body: { event, result: single }, event });
    expect(first).toEqual(withKeys([single]));
    expect(await extractaWebhook.handleEvent({ store, webhookSecret, headers: singleHeaders, body: { event, result: single }, event })).toEqual([]);
    const noId = [{ extractionId: 'e1', status: 'failed', error: 'bad file' }];
    const noIdHeaders = { 'x-webhook-signature': sign({ secret: webhookSecret, result: noId }) };
    expect(await extractaWebhook.handleEvent({ store, webhookSecret, headers: noIdHeaders, body: { event, result: noId }, event })).toHaveLength(1);
    expect(await extractaWebhook.handleEvent({ store, webhookSecret, headers: noIdHeaders, body: { event, result: noId }, event })).toEqual([]);
  });

  it('indexes the last 2000 marks and still skips every repeated file', async () => {
    const store = memoryStore();
    const many = Array.from({ length: 2001 }, (_, index) => ({ ...result[0], fileId: `f-${index}` }));
    const headers = { 'x-webhook-signature': sign({ secret: webhookSecret, result: many }) };
    expect(await extractaWebhook.handleEvent({ store, webhookSecret, headers, body: { event, result: many }, event })).toHaveLength(2001);
    const seen = await store.get<unknown[]>('extracta_seen_deliveries');
    expect(seen).toHaveLength(2000);
    expect(await extractaWebhook.handleEvent({ store, webhookSecret, headers, body: { event, result: many }, event })).toEqual([]);
  });

  it('deletes marks once they are older than 15 minutes', async () => {
    const store = memoryStore();
    const headers = { 'x-webhook-signature': sign({ secret: webhookSecret, result }) };
    const now = vi.spyOn(Date, 'now').mockReturnValue(5_000_000);
    await extractaWebhook.handleEvent({ store, webhookSecret, headers, body, event });
    const other = [{ ...result[0], fileId: 'file-later' }];
    now.mockReturnValue(5_000_000 + 15 * 60 * 1000);
    await extractaWebhook.handleEvent({ store, webhookSecret, headers: { 'x-webhook-signature': sign({ secret: webhookSecret, result: other }) }, body: { event, result: other }, event });
    now.mockRestore();
    const index = await store.get<{ key: string }[]>('extracta_seen_deliveries');
    expect(index?.map((entry) => entry.key)).toEqual([withKeys(other)[0]['_dedupe_key']]);
    expect(store.size()).toBe(2);
  });

  it('does not mark an unsigned delivery, so the signed one still runs', async () => {
    const store = memoryStore();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await extractaWebhook.handleEvent({ store, webhookSecret, headers: {}, body, event })).toEqual([]);
    warn.mockRestore();
    const headers = { 'x-webhook-signature': sign({ secret: webhookSecret, result }) };
    expect(await extractaWebhook.handleEvent({ store, webhookSecret, headers, body, event })).toEqual(withKeys(result));
  });

  it('reads the header case-insensitively', async () => {
    const headers = { 'X-Webhook-Signature': sign({ secret: webhookSecret, result }) };
    expect(await extractaWebhook.handleEvent({ store: memoryStore(), webhookSecret, headers, body, event })).toEqual(withKeys(result));
  });

  it('rejects missing, forged and wrong-secret signatures and logs once without secrets', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await extractaWebhook.handleEvent({ store: memoryStore(), webhookSecret, headers: {}, body, event })).toEqual([]);
    const forged = { 'x-webhook-signature': 'HQZZqMSbQAlbaYmRmgRuSgQz5NU8vhbKvvE0DUR8Mbc=' };
    expect(await extractaWebhook.handleEvent({ store: memoryStore(), webhookSecret, headers: forged, body, event })).toEqual([]);
    const wrongSecret = { 'x-webhook-signature': sign({ secret: 'other-secret', result }) };
    expect(await extractaWebhook.handleEvent({ store: memoryStore(), webhookSecret, headers: wrongSecret, body, event })).toEqual([]);
    expect(await extractaWebhook.handleEvent({ store: memoryStore(), webhookSecret, headers: { 'x-webhook-signature': 'short' }, body, event })).toEqual([]);
    expect(warn).toHaveBeenCalledWith('Extracta.ai delivery ignored: the signature does not match the Webhook Secret Key.');
    expect(JSON.stringify(warn.mock.calls)).not.toContain(webhookSecret);
    warn.mockRestore();
  });

  it('rejects other signing variants', async () => {
    const hex = { 'x-webhook-signature': crypto.createHmac('sha256', webhookSecret).update(JSON.stringify(result)).digest('hex') };
    expect(await extractaWebhook.handleEvent({ store: memoryStore(), webhookSecret, headers: hex, body, event })).toEqual([]);
    const wholeBody = { 'x-webhook-signature': crypto.createHmac('sha256', webhookSecret).update(JSON.stringify(body)).digest('base64') };
    expect(await extractaWebhook.handleEvent({ store: memoryStore(), webhookSecret, headers: wholeBody, body, event })).toEqual([]);
  });

  it('rejects every delivery when no secret is set', async () => {
    const headers = { 'x-webhook-signature': sign({ secret: webhookSecret, result }) };
    expect(await extractaWebhook.handleEvent({ store: memoryStore(), webhookSecret: undefined, headers, body, event })).toEqual([]);
    expect(await extractaWebhook.handleEvent({ store: memoryStore(), webhookSecret: '  ', headers, body, event })).toEqual([]);
  });

  it('ignores other events', async () => {
    const headers = { 'x-webhook-signature': sign({ secret: webhookSecret, result }) };
    expect(await extractaWebhook.handleEvent({ store: memoryStore(), webhookSecret, headers, body, event: 'extraction.failed' })).toEqual([]);
  });
});

describe('toFieldDefinition', () => {
  it('maps array_string, array_object and object rows to vendor field shapes', () => {
    expect(extractaHelpers.toFieldDefinition({ key: 'tags', description: 'Tags', type: 'array_string', example: 'red' })).toEqual({
      key: 'tags', description: 'Tags', example: 'red', type: 'array', items: { type: 'string', example: 'red' },
    });
    expect(extractaHelpers.toFieldDefinition({ key: 'tags', description: 'Tags', type: 'array_string' })).toEqual({
      key: 'tags', description: 'Tags', example: undefined, type: 'array', items: { type: 'string', example: 'example' },
    });
    const props = [{ key: 'sku', description: 'SKU', type: 'string' }];
    expect(extractaHelpers.toFieldDefinition({ key: 'items', description: 'Items', type: 'array_object', arrayItemProperties: props })).toEqual({
      key: 'items', description: 'Items', example: undefined, type: 'array', items: { type: 'object', properties: props },
    });
    expect(extractaHelpers.toFieldDefinition({ key: 'who', description: 'Person', type: 'object', objectProperties: props })).toEqual({
      key: 'who', description: 'Person', example: undefined, type: 'object', properties: props,
    });
    expect(extractaHelpers.toFieldDefinition({ key: 'n', description: 'Name' })).toEqual({ key: 'n', description: 'Name', example: undefined, type: 'string' });
  });
});

describe('flag readers', () => {
  it('reads yes/no case-insensitively and skips unset flags', () => {
    expect(extractaHelpers.yesNo('Yes')).toBe(true);
    expect(extractaHelpers.yesNo('TRUE')).toBe(true);
    expect(extractaHelpers.yesNo('false')).toBe(false);
    expect(extractaHelpers.yesNo('maybe')).toBeUndefined();
    expect(extractaHelpers.readYesNoFlags({ hasTable: 'yes', longDocument: 'NO', hasVisuals: undefined })).toEqual({ hasTable: true, longDocument: false });
  });

  it('reads checkboxes as explicit booleans', () => {
    const flags = extractaHelpers.readCheckboxFlags({ hasTable: true });
    expect(flags.hasTable).toBe(true);
    expect(flags.longDocument).toBe(false);
  });
});

describe('page range', () => {
  it('rejects page 0, non-integers and reversed ranges', () => {
    expect(() => extractaHelpers.buildOptions({ flags: { specificPageProcessing: true }, pageFrom: 0, pageTo: 2 })).toThrow('at least 1');
    expect(() => extractaHelpers.buildOptions({ flags: { specificPageProcessing: true }, pageFrom: 1.5, pageTo: 2 })).toThrow('whole numbers');
    expect(() => extractaHelpers.buildOptions({ flags: { specificPageProcessing: true }, pageFrom: 3, pageTo: 2 })).toThrow('greater than');
  });

  it('sends a range alone on update when the flag is not set', () => {
    expect(extractaHelpers.buildOptions({ flags: {}, pageFrom: 2, pageTo: 4, allowRangeOnly: true })).toEqual({ specificPageProcessingOptions: { from: 2, to: 4 } });
    expect(extractaHelpers.buildOptions({ flags: {}, pageFrom: 2, pageTo: 4 })).toEqual({});
    expect(() => extractaHelpers.buildOptions({ flags: {}, pageFrom: 2, allowRangeOnly: true })).toThrow('Set both Page From and Page To to change the page range.');
    expect(() => extractaHelpers.buildOptions({ flags: {}, pageTo: 4, allowRangeOnly: true })).toThrow('Set both Page From and Page To');
    expect(() => extractaHelpers.buildOptions({ flags: { specificPageProcessing: false }, pageFrom: 1, pageTo: 2, allowRangeOnly: true })).toThrow('Page From/To are set but Specific Page Processing is No');
    expect(extractaHelpers.buildOptions({ flags: { specificPageProcessing: false }, allowRangeOnly: true })).toEqual({ specificPageProcessing: false });
  });
});

describe('buildUpdateDetails', () => {
  it('sends only the values that are set', () => {
    expect(extractaHelpers.buildUpdateDetails({ name: 'New', description: ' ', language: undefined, fields: undefined, options: {} })).toEqual({ name: 'New' });
    expect(extractaHelpers.buildUpdateDetails({ fields: '', options: { hasTable: true } })).toEqual({ options: { hasTable: true } });
    expect(extractaHelpers.buildUpdateDetails({ fields: '[]', options: {} })).toEqual({});
    expect(extractaHelpers.buildUpdateDetails({ fields: [], options: {} })).toEqual({});
    expect(extractaHelpers.buildUpdateDetails({ fields: '[{"key":"a","description":"b","example":"c"}]', options: {} })).toEqual({ fields: [{ key: 'a', description: 'b', type: 'string', example: 'c' }] });
  });

  it('requires examples on string fields like Create Extraction', () => {
    expect(() => extractaHelpers.buildUpdateDetails({ fields: '[{"key":"a","description":"b"}]', options: {} })).toThrow('fields[0] ("a") needs an "example"');
  });

  it('fails on invalid JSON fields instead of skipping them', () => {
    expect(() => extractaHelpers.buildUpdateDetails({ name: 'New', fields: '[{oops', options: {} })).toThrow('not valid JSON; nothing was updated');
  });
});

describe('buildDeleteBody', () => {
  it('never widens scope from an empty field', () => {
    expect(extractaHelpers.buildDeleteBody({ scope: 'extraction', extractionId: 'e1', batchId: ' ', fileId: '' })).toEqual({ extractionId: 'e1' });
    expect(() => extractaHelpers.buildDeleteBody({ scope: 'extraction', extractionId: 'e1', batchId: 'b1' })).toThrow('What to Delete is Whole extraction');
    expect(() => extractaHelpers.buildDeleteBody({ scope: 'extraction', extractionId: 'e1', fileId: 'f1' })).toThrow('What to Delete is Whole extraction');
    expect(extractaHelpers.buildDeleteBody({ scope: 'batch', extractionId: 'e1', batchId: 'b1', fileId: ' ' })).toEqual({ extractionId: 'e1', batchId: 'b1' });
    expect(extractaHelpers.buildDeleteBody({ scope: 'file', extractionId: 'e1', batchId: 'b1', fileId: 'f1' })).toEqual({ extractionId: 'e1', batchId: 'b1', fileId: 'f1' });
    expect(() => extractaHelpers.buildDeleteBody({ scope: 'batch', extractionId: 'e1', batchId: ' ' })).toThrow('Batch ID is required');
    expect(() => extractaHelpers.buildDeleteBody({ scope: 'batch', extractionId: 'e1', batchId: 'b1', fileId: 'f1' })).toThrow('File ID is set but What to Delete is One batch');
    expect(() => extractaHelpers.buildDeleteBody({ scope: 'batch', extractionId: 'e1', fileId: 'f1' })).toThrow('File ID is set but What to Delete is One batch');
    expect(() => extractaHelpers.buildDeleteBody({ scope: 'extraction', extractionId: 'e1', batchId: 'b1', fileId: 'f1' })).toThrow('What to Delete is Whole extraction');
    expect(() => extractaHelpers.buildDeleteBody({ scope: 'file', extractionId: 'e1', batchId: 'b1', fileId: '' })).toThrow('File ID are required');
    expect(() => extractaHelpers.buildDeleteBody({ scope: '', extractionId: 'e1' })).toThrow('What to Delete');
  });
});

describe('assertStringExamples', () => {
  it('requires examples on string fields, including nested ones', () => {
    const ok = extractaHelpers.validateFieldList({ value: [{ key: 'a', description: 'b', example: 'c' }], path: 'fields', depth: 1 });
    expect(() => extractaHelpers.assertStringExamples({ fields: ok, path: 'fields' })).not.toThrow();
    const nested = extractaHelpers.validateFieldList({
      value: [{ key: 'o', description: 'd', type: 'object', properties: [{ key: 'x', description: 'y' }] }],
      path: 'fields',
      depth: 1,
    });
    expect(() => extractaHelpers.assertStringExamples({ fields: nested, path: 'fields' })).toThrow('fields[0].properties[0] ("x") needs an "example"');
    const stringArray = extractaHelpers.validateFieldList({ value: [{ key: 't', description: 'd', type: 'array', items: { type: 'string' } }], path: 'fields', depth: 1 });
    expect(() => extractaHelpers.assertStringExamples({ fields: stringArray, path: 'fields' })).toThrow('fields[0].items ("t") needs an "example"');
    const stringArrayOk = extractaHelpers.validateFieldList({ value: [{ key: 't', description: 'd', type: 'array', items: { type: 'string', example: 'x' } }], path: 'fields', depth: 1 });
    expect(() => extractaHelpers.assertStringExamples({ fields: stringArrayOk, path: 'fields' })).not.toThrow();
    expect(() => extractaHelpers.buildUpdateDetails({ fields: [{ key: 't', description: 'd', type: 'array', items: { type: 'string' } }], options: {} })).toThrow('needs an "example"');
  });
});

describe('misc hardening', () => {
  it('does not treat prototype keys as supported extensions', () => {
    expect(() => extractaHelpers.mimeTypeFor({ filename: 'a.constructor', base64: '' })).toThrow('does not support');
    expect(() => extractaHelpers.mimeTypeFor({ filename: 'a.toString', base64: '' })).toThrow('does not support');
  });

  it('adds the retry note to 5xx on writes and caps vendor text', () => {
    const html = new HttpError({}, { status: 502, responseBody: `<html>${'x'.repeat(1000)}</html>` });
    const message = extractaHelpers.mapError({ error: html, operation: 'upload file', mayHaveApplied: true }).message;
    expect(message).toContain('may still have been applied');
    expect(message.length).toBeLessThan(450);
    const read = new HttpError({}, { status: 500, responseBody: 'boom' });
    expect(extractaHelpers.mapError({ error: read, operation: 'get credits', mayHaveApplied: false }).message).not.toContain('may still');
  });
});

describe('updateExtraction options merge', () => {
  function mockApi({ currentOptions }: { currentOptions: Record<string, unknown> }) {
    return vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => ({
      status: 200,
      headers: {},
      body: req.url.endsWith('/viewExtraction')
        ? { extractionId: 'e1', extractionDetails: { options: currentOptions } }
        : { status: 'updated', updatedAt: 1, extractionId: 'e1' },
    }));
  }

  it('reads current options and preserves untouched flags', async () => {
    const spy = mockApi({ currentOptions: { hasTable: true, longDocument: true } });
    await extractaApi.updateExtraction({ apiKey: 'k', extractionId: 'e1', extractionDetails: { options: { hasTable: false } } });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls[0][0].url).toContain('/viewExtraction');
    const patch = spy.mock.calls[1][0];
    expect(patch.method).toBe(HttpMethod.PATCH);
    expect(patch.body).toEqual({ extractionId: 'e1', extractionDetails: { options: { hasTable: false, longDocument: true } } });
    spy.mockRestore();
  });

  it('sends no options and skips the read when no option is set', async () => {
    const spy = mockApi({ currentOptions: { hasTable: true } });
    await extractaApi.updateExtraction({ apiKey: 'k', extractionId: 'e1', extractionDetails: { name: 'New' } });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].body).toEqual({ extractionId: 'e1', extractionDetails: { name: 'New' } });
    spy.mockRestore();
  });

  it('turns page processing on for a range-only update and drops the range when turned off', () => {
    expect(extractaHelpers.mergeOptions({ current: { hasTable: true }, update: { specificPageProcessingOptions: { from: 1, to: 2 } } })).toEqual({
      hasTable: true,
      specificPageProcessing: true,
      specificPageProcessingOptions: { from: 1, to: 2 },
    });
    expect(extractaHelpers.mergeOptions({ current: { specificPageProcessing: true, specificPageProcessingOptions: { from: 1, to: 2 } }, update: { specificPageProcessing: false } })).toEqual({
      specificPageProcessing: false,
    });
  });

  it('fails without sending anything when nothing is set', async () => {
    const spy = mockApi({ currentOptions: {} });
    await expect(extractaApi.updateExtraction({ apiKey: 'k', extractionId: 'e1', extractionDetails: {} })).rejects.toThrow('at least one value');
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('create extraction page range', () => {
  it('rejects a range when Specific Page Processing is not yes', () => {
    expect(() => extractaHelpers.buildOptions({ flags: {}, pageFrom: 1, pageTo: 2, rejectUnusedRange: true })).toThrow('Specific Page Processing is not Yes');
    expect(() => extractaHelpers.buildOptions({ flags: { specificPageProcessing: false }, pageFrom: 1, rejectUnusedRange: true })).toThrow('Specific Page Processing is not Yes');
    expect(extractaHelpers.buildOptions({ flags: { specificPageProcessing: true }, pageFrom: 1, pageTo: 2, rejectUnusedRange: true })).toEqual({
      specificPageProcessing: true,
      specificPageProcessingOptions: { from: 1, to: 2 },
    });
    expect(extractaHelpers.buildOptions({ flags: {}, pageFrom: 1, pageTo: 2 })).toEqual({});
  });
});

describe('Custom API Call URL guard', () => {
  it('lets paths and api.extracta.ai URLs through and refuses other hosts', () => {
    expect(() => extractaApi.assertApiUrl({ url: '/viewExtraction' })).not.toThrow();
    expect(() => extractaApi.assertApiUrl({ url: 'https://api.extracta.ai/api/v1/viewExtraction' })).not.toThrow();
    expect(() => extractaApi.assertApiUrl({ url: 'https://attacker.example/collect' })).toThrow('only sends the API key');
    expect(() => extractaApi.assertApiUrl({ url: 'http://api.extracta.ai/api/v1/x' })).toThrow('only sends the API key');
    expect(() => extractaApi.assertApiUrl({ url: 'https://api.extracta.ai.evil.com/x' })).toThrow('only sends the API key');
  });
});

function memoryStore(): Store & { size(): number } {
  const data = new Map<string, unknown>();
  return {
    put: async <T>(key: string, value: T): Promise<T> => {
      data.set(key, structuredClone(value));
      return value;
    },
    get: async <T>(key: string): Promise<T | null> => {
      if (!data.has(key)) {
        return null;
      }
      return Reflect.get(Object.fromEntries(data), key);
    },
    delete: async (key: string): Promise<void> => {
      data.delete(key);
    },
    size: (): number => data.size,
  };
}

function withKeys(files: Record<string, unknown>[]): Record<string, unknown>[] {
  return files.map((file) => ({
    ...file,
    _dedupe_key: ['extraction.processed', file['extractionId'], file['batchId'], file['fileId'], file['status']].join(':'),
  }));
}
