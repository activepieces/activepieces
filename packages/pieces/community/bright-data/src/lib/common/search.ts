import { z } from 'zod';
import { brightDataClient } from './client';

async function searchWeb({ engine, ...params }: SearchParams & { engine: SearchEngine }): Promise<SearchResult[]> {
  if (engine !== 'auto') {
    return searchOn({ ...params, engine });
  }
  try {
    return await searchOn({ ...params, engine: 'google' });
  } catch (googleError) {
    if (brightDataClient.isAccountError(googleError)) {
      throw googleError;
    }
    try {
      return await searchOn({ ...params, engine: 'bing' });
    } catch (bingError) {
      throw new Error(`Neither search engine answered. ${messageOf(googleError)} ${messageOf(bingError)}`);
    }
  }
}

async function searchOn({ apiKey, query, engine, country, zone, maxResults }: SearchParams & { engine: ConcreteEngine }): Promise<SearchResult[]> {
  const { body, timeoutMs } = engine === 'google' ? googleRequest({ query, country }) : bingRequest({ query, country });
  const response = await brightDataClient.requestThroughZone({ apiKey, product: 'serp', zone, body, timeoutMs });
  const parsed = resultPageSchema.safeParse(response.body);
  if (!parsed.success) {
    const reason = brightDataClient.readHeader({ response, name: 'x-brd-error' }) ?? 'no results were returned';
    throw new Error(`${ENGINE_NAMES[engine]} search failed: ${reason.replace(/\.+$/, '')}. Try again in a moment, or use another search engine.`);
  }
  return parsed.data.organic.slice(0, maxResults).map((entry, index) => {
    const isDirectUrl = !isGoogleRedirect(entry.link);
    return {
      position: index + 1,
      title: entry.title,
      url: isDirectUrl ? withoutClickTracking(entry.link) : entry.link,
      description: entry.description,
      source: sourceOf({ entry, isDirectUrl }),
      is_direct_url: isDirectUrl,
      engine,
    };
  });
}

function googleRequest({ query, country }: { query: string; country: string | undefined }): EngineRequest {
  const params = new URLSearchParams({ q: query, brd_json: '1', ...(country ? { gl: country } : {}) });
  return {
    body: { url: `https://www.google.com/search?${params}`, headers: { 'x-unblock-resolve-links': String(RESOLVED_GOOGLE_LINKS) } },
    timeoutMs: 40000,
  };
}

function bingRequest({ query, country }: { query: string; country: string | undefined }): EngineRequest {
  const params = new URLSearchParams({ q: query });
  return {
    body: { url: `https://www.bing.com/search?${params}`, data_format: 'parsed_bing', ...(country ? { country } : {}) },
    timeoutMs: 90000,
  };
}

function isGoogleRedirect(url: string): boolean {
  return /^https?:\/\/(www\.)?google\.[a-z.]+\/(goto|url)\?/i.test(url);
}

function withoutClickTracking(url: string): string {
  if (!url.includes('srsltid=') || !URL.canParse(url)) {
    return url;
  }
  const parsed = new URL(url);
  parsed.searchParams.delete('srsltid');
  return parsed.toString();
}

function sourceOf({ entry, isDirectUrl }: { entry: OrganicResult; isDirectUrl: boolean }): string | null {
  if (isDirectUrl && URL.canParse(entry.link)) {
    return new URL(entry.link).hostname.replace(/^www\./, '');
  }
  const [shownSite] = entry.display_link.split(' ');
  if (shownSite.startsWith('http') && URL.canParse(shownSite)) {
    return new URL(shownSite).hostname.replace(/^www\./, '');
  }
  return entry.source || null;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const text = z.string().catch('');

const organicResultSchema = z.object({ title: text, link: text, description: text, display_link: text, source: text });

const resultPageSchema = z.object({ organic: z.array(organicResultSchema).default([]) });

const ENGINE_NAMES: Record<ConcreteEngine, string> = { google: 'Google', bing: 'Bing' };

const RESOLVED_GOOGLE_LINKS = 4;

export const brightDataSearch = { searchWeb, isGoogleRedirect };

export type SearchEngine = 'auto' | ConcreteEngine;

type ConcreteEngine = 'google' | 'bing';

type OrganicResult = z.infer<typeof organicResultSchema>;

type EngineRequest = { body: Record<string, unknown>; timeoutMs: number };

type SearchParams = {
  apiKey: string;
  query: string;
  country: string | undefined;
  zone: string | undefined;
  maxResults: number;
};

type SearchResult = {
  position: number;
  title: string;
  url: string;
  description: string;
  source: string | null;
  is_direct_url: boolean;
  engine: ConcreteEngine;
};
