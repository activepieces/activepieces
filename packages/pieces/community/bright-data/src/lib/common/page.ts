import { HttpResponse } from '@activepieces/pieces-common';
import { brightDataClient } from './client';
import { brightDataSearch } from './search';

async function readPage({ apiKey, url, format, country, zone }: ReadPageParams): Promise<Page> {
  const target = normalizeUrl(url);
  const attempt = () =>
    brightDataClient.requestThroughZone({
      apiKey,
      product: 'unblocker',
      zone,
      body: { url: target, ...(format === 'html' ? {} : { data_format: format }), ...(country ? { country } : {}) },
      timeoutMs: 120000,
      responseType: 'arraybuffer',
    });
  const first = toPage({ response: await attempt(), url: target });
  const page = first.data.length === 0 && !isFinal(first) ? toPage({ response: await attempt(), url: target }) : first;
  assertLoaded(page);
  return page;
}

function normalizeUrl(url: string): string {
  const trimmed = url.trim();
  const target = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (!/^https?:\/\//i.test(target) || !URL.canParse(target)) {
    throw new Error(`"${url}" is not a web address. Use a full URL such as https://example.com/page.`);
  }
  if (brightDataSearch.isGoogleRedirect(target)) {
    throw new Error('This is a Google redirect link, which cannot be read. Use a search result where is_direct_url is true, or search again with Bing.');
  }
  return target;
}

function toPage({ response, url }: { response: HttpResponse<unknown>; url: string }): Page {
  const status = Number(brightDataClient.readHeader({ response, name: 'x-brd-status-code' }));
  return {
    url,
    data: Buffer.isBuffer(response.body) ? response.body : Buffer.alloc(0),
    statusCode: status || null,
    errorCode: brightDataClient.readHeader({ response, name: 'x-brd-error-code' }),
    errorMessage: brightDataClient.readHeader({ response, name: 'x-brd-error' }),
  };
}

function isFinal(page: Page): boolean {
  return isUnknownHost(page) || page.errorCode === 'invalid_path' || isNotFound(page.statusCode);
}

function isUnknownHost({ errorCode, errorMessage }: Page): boolean {
  return errorCode === 'dns_failed' || /resolve host/i.test(errorMessage ?? '');
}

function assertLoaded(page: Page): void {
  const { url, data, statusCode, errorMessage } = page;
  if (isUnknownHost(page)) {
    throw new Error(`The site in ${url} does not exist. Check the URL.`);
  }
  if (isNotFound(statusCode)) {
    throw new Error(`${url} was not found (HTTP ${statusCode}). Check the URL.`);
  }
  const isEmpty = data.length === 0 || data.toString('utf8', 0, 200).trim() === '';
  const isErrorText = errorMessage !== null && data.length < 2000 && data.toString('utf8').trim() === errorMessage.trim();
  if (isEmpty || isErrorText) {
    const reason = errorMessage ?? (statusCode ? `HTTP ${statusCode}` : 'the page came back empty');
    throw new Error(`${url} could not be loaded: ${reason.replace(/\.+$/, '')}. Try again later or use another source.`);
  }
}

function isNotFound(statusCode: number | null): boolean {
  return statusCode === 404 || statusCode === 410;
}

export const brightDataPage = { readPage };

export type PageFormat = 'markdown' | 'html' | 'screenshot';

type ReadPageParams = {
  apiKey: string;
  url: string;
  format: PageFormat;
  country: string | undefined;
  zone: string | undefined;
};

type Page = {
  url: string;
  data: Buffer;
  statusCode: number | null;
  errorCode: string | null;
  errorMessage: string | null;
};
