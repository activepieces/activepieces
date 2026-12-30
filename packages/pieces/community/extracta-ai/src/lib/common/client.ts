import FormData from 'form-data';
import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';

const BASE_URL = 'https://api.extracta.ai/api/v1';

const MIME_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  tiff: 'image/tiff',
  tif: 'image/tiff',
  bmp: 'image/bmp',
};

const MAX_FIELD_DEPTH = 5;
const MAX_VENDOR_TEXT = 300;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readText(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return undefined;
}

function vendorMessage(body: unknown): string | undefined {
  if (isRecord(body)) {
    return readText(body['message']) ?? readText(body['error']);
  }
  return readText(body);
}

function mapError({ error, operation, mayHaveApplied }: { error: unknown; operation: string; mayHaveApplied: boolean }): Error {
  if (error instanceof HttpError) {
    const status = error.response.status;
    const rawDetail = vendorMessage(error.response.body);
    const detail = rawDetail && rawDetail.length > MAX_VENDOR_TEXT ? `${rawDetail.slice(0, MAX_VENDOR_TEXT)}…` : rawDetail;
    const suffix = detail ? `: ${detail}` : '';
    if (status === 401) {
      return new Error(`Extracta.ai ${operation} failed with status 401: authentication failed, check your API key${suffix}`);
    }
    if (status === 403) {
      return new Error(`Extracta.ai ${operation} failed with status 403: access denied${suffix}`);
    }
    if (status === 429) {
      return new Error(`Extracta.ai ${operation} failed with status 429: rate limit exceeded, wait a few seconds and retry${suffix}`);
    }
    const retryNote = status >= 500 && mayHaveApplied ? ' The request may still have been applied; check before retrying.' : '';
    return new Error(`Extracta.ai ${operation} failed with status ${status}${suffix}${retryNote}`);
  }
  const reason = error instanceof Error ? error.message : String(error);
  const note = mayHaveApplied ? ' The request may still have been applied; check before retrying.' : '';
  return new Error(`Extracta.ai ${operation} failed: ${reason}.${note}`);
}

async function request({ apiKey, method, path, body, multipart, operation }: RequestParams): Promise<unknown> {
  const authHeaders = { Accept: 'application/json', Authorization: `Bearer ${apiKey}` };
  try {
    const response = multipart
      ? await httpClient.sendRequest({
          method,
          url: `${BASE_URL}${path}`,
          headers: { ...multipart.getHeaders(), ...authHeaders },
          body: multipart,
        })
      : await httpClient.sendRequest({
          method,
          url: `${BASE_URL}${path}`,
          headers: { ...authHeaders, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
          body,
        });
    return response.body;
  } catch (error) {
    throw mapError({ error, operation, mayHaveApplied: method !== HttpMethod.GET && operation !== 'get results' && operation !== 'view extraction' });
  }
}

function fileExtension({ filename, extension }: { filename: string; extension?: string }): string | undefined {
  const fromExtension = readText(extension)?.replace(/^\./, '').toLowerCase();
  if (fromExtension && Object.hasOwn(MIME_TYPES, fromExtension)) {
    return fromExtension;
  }
  const dot = filename.lastIndexOf('.');
  if (dot < 0 || dot === filename.length - 1) {
    return fromExtension;
  }
  return filename.slice(dot + 1).toLowerCase();
}

function sniffExtension(base64: string): string | undefined {
  const head = Buffer.from(base64.slice(0, 16), 'base64');
  const starts = (bytes: number[]) => bytes.every((byte, index) => head[index] === byte);
  if (starts([0x25, 0x50, 0x44, 0x46])) return 'pdf';
  if (starts([0x89, 0x50, 0x4e, 0x47])) return 'png';
  if (starts([0xff, 0xd8, 0xff])) return 'jpg';
  if (starts([0x49, 0x49, 0x2a, 0x00]) || starts([0x4d, 0x4d, 0x00, 0x2a]) || starts([0x49, 0x49, 0x2b, 0x00]) || starts([0x4d, 0x4d, 0x00, 0x2b])) return 'tiff';
  if (starts([0x42, 0x4d]) && head.length >= 10 && head.readUInt32LE(6) === 0) return 'bmp';
  if (starts([0xd0, 0xcf, 0x11, 0xe0]) && Buffer.from(base64, 'base64').includes(Buffer.from('WordDocument', 'utf16le'))) return 'doc';
  if (starts([0x50, 0x4b, 0x03, 0x04]) && Buffer.from(base64, 'base64').includes('word/document.xml')) return 'docx';
  return undefined;
}

function resolveFileType(file: UploadFileInput): { extension: string; mimeType: string; filename: string } {
  const named = fileExtension({ filename: file.filename, extension: file.extension });
  if (named && Object.hasOwn(MIME_TYPES, named)) {
    return { extension: named, mimeType: MIME_TYPES[named], filename: withExtension({ filename: file.filename, extension: named }) };
  }
  const sniffed = sniffExtension(file.base64);
  if (!sniffed) {
    throw new Error(
      `Extracta.ai does not support the file "${file.filename}". Supported types: ${SUPPORTED_FILE_TYPES.join(', ')}.`
    );
  }
  return { extension: sniffed, mimeType: MIME_TYPES[sniffed], filename: withExtension({ filename: file.filename, extension: sniffed }) };
}

function withExtension({ filename, extension }: { filename: string; extension: string }): string {
  const trimmed = filename.replace(/\.+$/, '');
  const dot = trimmed.lastIndexOf('.');
  const suffix = dot >= 0 ? trimmed.slice(dot + 1).toLowerCase() : '';
  if (Object.hasOwn(MIME_TYPES, suffix)) {
    return dot === 0 ? `file${trimmed}` : trimmed;
  }
  const stem = suffix === 'bin' || suffix === 'octet-stream' ? trimmed.slice(0, dot) : trimmed;
  return `${stem || 'file'}.${extension}`;
}

function mimeTypeFor(file: UploadFileInput): string {
  return resolveFileType(file).mimeType;
}

function buildUploadForm({ file, extractionId, batchId }: { file: UploadFileInput; extractionId: string; batchId?: string }): FormData {
  const { mimeType, filename } = resolveFileType(file);
  const form = new FormData();
  form.append('extractionId', extractionId);
  if (batchId) {
    form.append('batchId', batchId);
  }
  form.append('files', Buffer.from(file.base64, 'base64'), { filename, contentType: mimeType });
  return form;
}

function validateField({ value, path, depth }: { value: unknown; path: string; depth: number }): ExtractaField {
  if (!isRecord(value)) {
    throw new Error(`${path} must be an object with "key", "description" and "type".`);
  }
  const key = readText(value['key']);
  if (!key) {
    throw new Error(`${path}.key is required.`);
  }
  const description = readText(value['description']) ?? '';
  const type = readText(value['type'])?.toLowerCase() ?? 'string';
  const field: ExtractaField = { key, description, type };
  const example = readText(value['example']);
  if (example) {
    field.example = example;
  }
  if (type === 'object' && value['properties'] !== undefined) {
    field.properties = validateFieldList({ value: value['properties'], path: `${path}.properties`, depth: depth + 1 });
  }
  if (type === 'array') {
    const items = value['items'];
    if (!isRecord(items)) {
      throw new Error(`${path}.items is required for array fields, e.g. {"type":"string"} or {"type":"object","properties":[...]}.`);
    }
    const itemType = readText(items['type'])?.toLowerCase() ?? 'string';
    const arrayItems: ExtractaArrayItems = { type: itemType };
    const itemExample = readText(items['example']);
    if (itemExample) {
      arrayItems.example = itemExample;
    }
    if (itemType === 'object' && items['properties'] !== undefined) {
      arrayItems.properties = validateFieldList({ value: items['properties'], path: `${path}.items.properties`, depth: depth + 1 });
    }
    field.items = arrayItems;
  }
  return field;
}

function validateFieldList({ value, path, depth }: { value: unknown; path: string; depth: number }): ExtractaField[] {
  if (depth > MAX_FIELD_DEPTH) {
    throw new Error(`${path} is nested deeper than ${MAX_FIELD_DEPTH} levels.`);
  }
  const list = parseJsonValue(value);
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error(`${path} must be a non-empty array of field definitions.`);
  }
  const fields = list.map((item, index) => validateField({ value: item, path: `${path}[${index}]`, depth }));
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const field of fields) {
    if (seen.has(field.key)) {
      duplicates.add(field.key);
    }
    seen.add(field.key);
  }
  if (duplicates.size > 0) {
    throw new Error(`${path} has duplicate keys: ${[...duplicates].join(', ')}.`);
  }
  return fields;
}

function parseJsonValue(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  try {
    return JSON.parse(value);
  } catch {
    throw new Error('Fields must be valid JSON.');
  }
}

function buildOptions({ flags, pageFrom, pageTo, allowRangeOnly, rejectUnusedRange }: BuildOptionsParams): ExtractionOptions {
  const options: ExtractionOptions = {};
  for (const flag of OPTION_FLAGS) {
    const value = flags[flag];
    if (value !== undefined) {
      options[flag] = value;
    }
  }
  const hasRange = pageFrom !== undefined || pageTo !== undefined;
  if (rejectUnusedRange === true && hasRange && options.specificPageProcessing !== true) {
    throw new Error('Page From/To are set but Specific Page Processing is not Yes — set it to Yes, or clear Page From and Page To.');
  }
  if (allowRangeOnly === true && hasRange && options.specificPageProcessing === false) {
    throw new Error('Page From/To are set but Specific Page Processing is No — set it to Yes, or clear Page From and Page To.');
  }
  const wantsRange = options.specificPageProcessing === true || (allowRangeOnly === true && hasRange && options.specificPageProcessing !== false);
  if (wantsRange) {
    if (options.specificPageProcessing !== true && (pageFrom === undefined || pageTo === undefined)) {
      throw new Error('Set both Page From and Page To to change the page range.');
    }
    options.specificPageProcessingOptions = validatePageRange({ pageFrom, pageTo });
  }
  return options;
}

function validatePageRange({ pageFrom, pageTo }: { pageFrom?: number; pageTo?: number }): { from: number; to: number } {
  if (pageFrom === undefined || pageTo === undefined) {
    throw new Error('Page From and Page To are required when Specific Page Processing is enabled.');
  }
  if (!Number.isInteger(pageFrom) || !Number.isInteger(pageTo)) {
    throw new Error('Page From and Page To must be whole numbers.');
  }
  if (pageFrom < 1) {
    throw new Error('Page From must be at least 1.');
  }
  if (pageFrom > pageTo) {
    throw new Error('Page From must not be greater than Page To.');
  }
  return { from: pageFrom, to: pageTo };
}

function yesNo(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') {
    return value;
  }
  const text = readText(value)?.toLowerCase();
  if (text === 'yes' || text === 'true') {
    return true;
  }
  if (text === 'no' || text === 'false') {
    return false;
  }
  return undefined;
}

function readYesNoFlags(values: Partial<Record<OptionFlag, unknown>>): Partial<Record<OptionFlag, boolean>> {
  return OPTION_FLAGS.reduce<Partial<Record<OptionFlag, boolean>>>((flags, flag) => {
    const value = yesNo(values[flag]);
    return value === undefined ? flags : { ...flags, [flag]: value };
  }, {});
}

function readCheckboxFlags(values: Partial<Record<OptionFlag, unknown>>): Partial<Record<OptionFlag, boolean>> {
  return OPTION_FLAGS.reduce<Partial<Record<OptionFlag, boolean>>>(
    (flags, flag) => ({ ...flags, [flag]: values[flag] === true }),
    {}
  );
}

function toFieldDefinition(row: unknown): unknown {
  if (!isRecord(row)) {
    return row;
  }
  const rawType = readText(row['type'])?.toLowerCase() ?? 'string';
  const base = { key: row['key'], description: row['description'], example: row['example'] };
  if (rawType === 'array_string') {
    return { ...base, type: 'array', items: { type: 'string', example: readText(row['example']) ?? 'example' } };
  }
  if (rawType === 'array_object') {
    return { ...base, type: 'array', items: { type: 'object', properties: row['arrayItemProperties'] } };
  }
  if (rawType === 'object') {
    return { ...base, type: 'object', properties: row['objectProperties'] };
  }
  return { ...base, type: rawType };
}

function assertStringExamples({ fields, path }: { fields: ExtractaField[]; path: string }): void {
  fields.forEach((field, index) => {
    const fieldPath = `${path}[${index}]`;
    if (field.type === 'string' && !field.example) {
      throw new Error(`${fieldPath} ("${field.key}") needs an "example": Extracta.ai requires key, description, example and type for string fields.`);
    }
    if (field.properties) {
      assertStringExamples({ fields: field.properties, path: `${fieldPath}.properties` });
    }
    if (field.items?.type === 'string' && !field.items.example) {
      throw new Error(`${fieldPath}.items ("${field.key}") needs an "example": Extracta.ai requires an example for arrays of strings.`);
    }
    if (field.items?.properties) {
      assertStringExamples({ fields: field.items.properties, path: `${fieldPath}.items.properties` });
    }
  });
}

function parseOptionalFields(value: unknown): ExtractaField[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === 'string') {
    const text = value.trim();
    if (text.length === 0) {
      return undefined;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('Fields is not valid JSON; nothing was updated. Pass a JSON array of field definitions or leave it empty.');
    }
    return parseOptionalFields(parsed);
  }
  if (Array.isArray(value) && value.length === 0) {
    return undefined;
  }
  const fields = validateFieldList({ value, path: 'fields', depth: 1 });
  assertStringExamples({ fields, path: 'fields' });
  return fields;
}

function buildUpdateDetails({ name, description, language, fields, options }: UpdateDetailsInput): Record<string, unknown> {
  const parsedFields = parseOptionalFields(fields);
  const trimmedName = readText(name);
  const trimmedDescription = readText(description);
  const trimmedLanguage = readText(language);
  return {
    ...(trimmedName ? { name: trimmedName } : {}),
    ...(trimmedDescription ? { description: trimmedDescription } : {}),
    ...(trimmedLanguage ? { language: trimmedLanguage } : {}),
    ...(Object.keys(options).length > 0 ? { options } : {}),
    ...(parsedFields ? { fields: parsedFields } : {}),
  };
}

function mergeOptions({ current, update }: { current: unknown; update: ExtractionOptions }): Record<string, unknown> {
  const base = isRecord(current) ? current : {};
  const merged: Record<string, unknown> = { ...base, ...update };
  if (update.specificPageProcessing === false) {
    delete merged['specificPageProcessingOptions'];
  }
  if (update.specificPageProcessingOptions && update.specificPageProcessing === undefined) {
    merged['specificPageProcessing'] = true;
  }
  return merged;
}

async function updateExtraction({ apiKey, extractionId, extractionDetails }: { apiKey: string; extractionId: string; extractionDetails: Record<string, unknown> }): Promise<unknown> {
  if (Object.keys(extractionDetails).length === 0) {
    throw new Error('Set at least one value to update.');
  }
  const update = extractionDetails['options'];
  const details = { ...extractionDetails };
  if (isRecord(update)) {
    const view = await request({ apiKey, method: HttpMethod.POST, path: '/viewExtraction', body: { extractionId }, operation: 'view extraction' });
    const current = isRecord(view) && isRecord(view['extractionDetails']) ? view['extractionDetails']['options'] : undefined;
    details['options'] = mergeOptions({ current, update });
  }
  return request({ apiKey, method: HttpMethod.PATCH, path: '/updateExtraction', body: { extractionId, extractionDetails: details }, operation: 'update extraction' });
}

function buildDeleteBody({ scope, extractionId, batchId, fileId }: DeleteBodyInput): Record<string, string> {
  const id = readText(extractionId);
  if (!id) {
    throw new Error('Extraction ID is required.');
  }
  const batch = readText(batchId);
  const file = readText(fileId);
  if (scope === 'extraction') {
    if (batch || file) {
      throw new Error('Batch ID / File ID are set but What to Delete is Whole extraction — pick Batch or File, or clear them; nothing was deleted.');
    }
    return { extractionId: id };
  }
  if (scope === 'batch') {
    if (file) {
      throw new Error('File ID is set but What to Delete is One batch — pick One file, or clear File ID; nothing was deleted.');
    }
    if (!batch) {
      throw new Error('Batch ID is required to delete a batch; nothing was deleted.');
    }
    return { extractionId: id, batchId: batch };
  }
  if (scope === 'file') {
    if (!batch || !file) {
      throw new Error('Batch ID and File ID are required to delete a file; nothing was deleted.');
    }
    return { extractionId: id, batchId: batch, fileId: file };
  }
  throw new Error('What to Delete must be "extraction", "batch" or "file"; nothing was deleted.');
}

function readUploadFiles(value: unknown): UploadedFile[] {
  if (!isRecord(value) || !Array.isArray(value['files'])) {
    return [];
  }
  return value['files'].filter(isRecord).map((file) => ({
    fileId: readText(file['fileId']),
    fileName: readText(file['fileName']),
    numberOfPages: typeof file['numberOfPages'] === 'number' ? file['numberOfPages'] : undefined,
    url: readText(file['url']),
  }));
}

function flattenBatches(value: unknown): ExtractionBatch[] {
  if (!isRecord(value)) {
    return [];
  }
  return Object.entries(value).map(([batchId, batch]) => {
    const record = isRecord(batch) ? batch : {};
    return {
      batchId,
      filesNo: typeof record['filesNo'] === 'number' ? record['filesNo'] : undefined,
      status: readText(record['status']),
      startTime: typeof record['startTime'] === 'number' || typeof record['startTime'] === 'string' ? record['startTime'] : undefined,
      origin: readText(record['origin']),
    };
  });
}

const SUPPORTED_FILE_TYPES = ['pdf', 'docx', 'doc', 'txt', 'jpeg', 'jpg', 'png', 'tiff', 'tif', 'bmp'];

const OPTION_FLAGS = [
  'hasTable',
  'hasVisuals',
  'handwrittenTextRecognition',
  'checkboxRecognition',
  'longDocument',
  'splitPdfPages',
  'specificPageProcessing',
] as const;

const LANGUAGES = [
  'Multi-Lingual',
  'Arabic',
  'Bangla',
  'Bulgarian',
  'Croatian',
  'Czech',
  'English',
  'Filipino',
  'French',
  'German',
  'Hindi',
  'Hungarian',
  'Italian',
  'Nepali',
  'Polish',
  'Portuguese',
  'Romanian',
  'Russian',
  'Serbian',
  'Spanish',
  'Turkish',
  'Ukrainian',
  'Urdu',
  'Vietnamese',
];

function assertApiUrl({ url }: { url: unknown }): void {
  const text = typeof url === 'string' ? url.trim() : '';
  if (!/^https?:\/\//i.test(text)) {
    return;
  }
  const parsed = URL.canParse(text) ? new URL(text) : undefined;
  if (!parsed || parsed.protocol !== 'https:' || parsed.hostname !== API_HOST) {
    throw new Error(`Custom API Call only sends the API key to https://${API_HOST}. Use a path such as /viewExtraction, or a full URL on that host.`);
  }
}

export const extractaApi = { request, updateExtraction, assertApiUrl };

export const extractaHelpers = {
  isRecord,
  readText,
  vendorMessage,
  mapError,
  fileExtension,
  mimeTypeFor,
  buildUploadForm,
  validateFieldList,
  buildOptions,
  yesNo,
  readYesNoFlags,
  readCheckboxFlags,
  toFieldDefinition,
  assertStringExamples,
  parseOptionalFields,
  buildUpdateDetails,
  buildDeleteBody,
  mergeOptions,
  validatePageRange,
  readUploadFiles,
  flattenBatches,
};

export { SUPPORTED_FILE_TYPES, OPTION_FLAGS, LANGUAGES, MIME_TYPES };

export type OptionFlag = (typeof OPTION_FLAGS)[number];

export type ExtractionOptions = Partial<Record<OptionFlag, boolean>> & {
  specificPageProcessingOptions?: { from: number; to: number };
};

export type ExtractaArrayItems = {
  type: string;
  example?: string;
  properties?: ExtractaField[];
};

export type ExtractaField = {
  key: string;
  description: string;
  type: string;
  example?: string;
  properties?: ExtractaField[];
  items?: ExtractaArrayItems;
};

export type UploadFileInput = {
  filename: string;
  base64: string;
  extension?: string;
};

export type UploadedFile = {
  fileId?: string;
  fileName?: string;
  numberOfPages?: number;
  url?: string;
};

export type ExtractionBatch = {
  batchId: string;
  filesNo?: number;
  status?: string;
  startTime?: number | string;
  origin?: string;
};

type RequestParams = {
  apiKey: string;
  method: HttpMethod;
  path: string;
  body?: unknown;
  multipart?: FormData;
  operation: string;
};

type BuildOptionsParams = {
  flags: Partial<Record<OptionFlag, boolean>>;
  pageFrom?: number;
  pageTo?: number;
  allowRangeOnly?: boolean;
  rejectUnusedRange?: boolean;
};

type UpdateDetailsInput = {
  name?: string;
  description?: string;
  language?: string;
  fields?: unknown;
  options: ExtractionOptions;
};

type DeleteBodyInput = {
  scope: string;
  extractionId: string;
  batchId?: string;
  fileId?: string;
};

const API_HOST = 'api.extracta.ai';
