import { acceptsRequestBody, HttpHeaders, HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { DynamicPropsValue, isEmpty, isNil } from '@activepieces/pieces-framework';
import FormData from 'form-data';

function toSendableQueryParams(rows: Record<string, unknown> | undefined): QueryParams {
  return Object.fromEntries(
    Object.entries(rows ?? {})
      .filter(([name]) => name.trim() !== '')
      .map(([name, value]) => [name, String(value)])
  );
}

function toSendableHeaders(headers: Record<string, unknown> | undefined): HttpHeaders {
  return Object.fromEntries(
    Object.entries(headers ?? {})
      .filter(([name, value]) => name.trim() !== '' && value !== undefined && !SET_BY_THE_CLIENT.includes(name.trim().toLowerCase()))
      .map(([name, value]) => [name, Array.isArray(value) ? value.map(String) : String(value)])
  );
}

function toFormData(body: DynamicPropsValue): FormData {
  assertHasData(body);
  const rows = body['data'] ?? [];
  if (!Array.isArray(rows)) {
    throw new InvalidRequestError('Form Data must be a list of fields, each with a Field Name, a Field Type and a value.');
  }
  const formData = new FormData();
  for (const row of rows) {
    if (!isUntouchedRow(row)) {
      appendRow({ formData, row });
    }
  }
  return formData;
}

function toBody({ method, bodyType, body, headers }: ToBodyParams): { body: unknown; headers: HttpHeaders } {
  if (acceptsRequestBody(method) && bodyType !== 'none') {
    assertHasData(body);
  }
  const data = body['data'];
  if (bodyType === 'raw' && !isEmpty(body['content_type'])) {
    return { body: data, headers: { 'Content-Type': body['content_type'], ...headers } };
  }
  if (bodyType === 'json' && isObject(data) && isFormEncoded(headers)) {
    const pairs = Object.entries(data).flatMap(([name, value]) => toFormPairs({ name, value }));
    return { body: new URLSearchParams(pairs).toString(), headers };
  }
  return { body: data, headers };
}

function isUntouchedRow(row: unknown): boolean {
  return (
    isObject(row) &&
    row['fieldName'] === '' &&
    Object.entries(row).every(([key, value]) => key === 'fieldType' || isNil(value) || value === '')
  );
}

function appendRow({ formData, row }: { formData: FormData; row: FormDataRow | null }): void {
  const { fieldName, fieldType, textFieldValue, fileFieldValue } = row ?? {};
  if (isNil(fieldName) || String(fieldName).trim() === '') {
    throw new InvalidRequestError('Every Form Data row needs a Field Name. Fill it in or remove the row.');
  }
  if (fieldType === 'file') {
    if (isNil(fileFieldValue) || isEmpty(fileFieldValue)) {
      throw new InvalidRequestError(
        `The file for the form field "${fieldName}" is missing. Check that File Field Value is set and that its link still works.`
      );
    }
    if (typeof fileFieldValue !== 'object' || isNil(fileFieldValue.data)) {
      throw new InvalidRequestError(
        `The value for the form field "${fieldName}" is not a file. A link or base64 text becomes a file only when the step runs inside a flow.`
      );
    }
    formData.append(fieldName, fileFieldValue.data, { filename: fileFieldValue.filename });
    return;
  }
  if (isEmpty(textFieldValue) && !isEmpty(fileFieldValue)) {
    throw new InvalidRequestError(`The form field "${fieldName}" is set to Text but holds a file. Change its Field Type to File.`);
  }
  formData.append(fieldName, toText(textFieldValue));
}

function toText(value: unknown): string {
  if (isEmpty(value)) {
    return '';
  }
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

function assertHasData(body: DynamicPropsValue): void {
  const otherNames = Object.keys(body).filter((name) => name !== 'data' && name !== 'content_type');
  if (isNil(body['data']) && otherNames.length > 0) {
    throw new InvalidRequestError(`The body must be placed under "data". Found: ${otherNames.join(', ')}.`);
  }
}

function isFormEncoded(headers: HttpHeaders): boolean {
  return Object.entries(headers).some(
    ([name, value]) => name.toLowerCase() === 'content-type' && String(value).toLowerCase().includes('application/x-www-form-urlencoded')
  );
}

function toFormPairs({ name, value }: { name: string; value: unknown }): [string, string][] {
  if (isNil(value)) {
    return [];
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return [[name, '']];
    }
    const listName = name.endsWith('[]') ? name : `${name}[]`;
    return value.flatMap((item, index) => toFormPairs({ name: typeof item === 'object' ? `${name}[${index}]` : listName, value: item }));
  }
  if (isObject(value)) {
    return Object.entries(value).flatMap(([key, child]) => toFormPairs({ name: `${name}[${key}]`, value: child }));
  }
  return [[name, String(value)]];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const SET_BY_THE_CLIENT = ['content-length', 'transfer-encoding', 'expect', 'keep-alive', 'upgrade'];

export class InvalidRequestError extends Error {}

export const httpRequestUtils = {
  toSendableQueryParams,
  toSendableHeaders,
  toFormData,
  toBody,
};

type FormDataRow = {
  fieldName?: string | null;
  fieldType?: 'text' | 'file' | null;
  textFieldValue?: unknown;
  fileFieldValue?: { filename: string; data: Buffer } | string | null;
};

type ToBodyParams = {
  method: HttpMethod;
  bodyType: string | undefined;
  body: DynamicPropsValue;
  headers: HttpHeaders;
};
