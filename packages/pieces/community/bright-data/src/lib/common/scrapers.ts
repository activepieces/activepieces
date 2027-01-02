import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { z } from 'zod';
import { brightDataClient } from './client';

async function findScrapers({ query, limit }: { query: string; limit: number }): Promise<Scraper[]> {
  const catalog = await loadCatalog();
  const words = toSearchWords(query).map((word) => (catalog.some((scraper) => scoreOf({ scraper, words: [word] }) > 0) ? word : word.replace(/s$/, '')));
  if (words.length === 0) {
    return catalog
      .filter((scraper) => POPULAR_DOMAINS.includes(scraper.domain))
      .sort((a, b) => comparePopularity({ a, b }))
      .slice(0, limit);
  }
  const scored = catalog.map((scraper) => ({ scraper, score: scoreOf({ scraper, words }) }));
  const bestScore = Math.max(...scored.map(({ score }) => score));
  return scored
    .filter(({ score }) => score > 0 && score * 2 >= bestScore)
    .sort((a, b) => b.score - a.score || comparePopularity({ a: a.scraper, b: b.scraper }))
    .slice(0, limit)
    .map(({ scraper }) => scraper);
}

async function getMethods({ apiKey, scraperId }: { apiKey: string; scraperId: string }): Promise<Record<string, ScraperMethod>> {
  const response = await brightDataClient.request({
    apiKey,
    method: HttpMethod.GET,
    path: '/datasets/v3/scrapers',
    queryParams: { dataset_id: scraperId },
    timeoutMs: 30000,
  });
  const candidates = Array.isArray(response.body) ? response.body : [response.body];
  const details = candidates.map((candidate) => scraperDetailsSchema.safeParse(candidate).data).find((candidate) => candidate?.id === scraperId);
  if (!details) {
    throw new Error(`No Bright Data scraper has the ID "${scraperId}". Use Find Scrapers to look one up.`);
  }
  return details.scrapers;
}

async function startRun({ apiKey, scraperId, method, inputs, limitPerInput }: StartRunParams): Promise<string> {
  const discovery: Record<string, string> = method.startsWith(DISCOVER_PREFIX)
    ? { type: 'discover_new', discover_by: method.slice(DISCOVER_PREFIX.length), limit_per_input: String(limitPerInput) }
    : {};
  const response = await brightDataClient.request({
    apiKey,
    method: HttpMethod.POST,
    path: '/datasets/v3/trigger',
    queryParams: { dataset_id: scraperId, include_errors: 'true', ...discovery },
    body: inputs,
  });
  const run = z.object({ snapshot_id: z.string().min(1) }).safeParse(response.body);
  if (!run.success) {
    throw new Error('Bright Data accepted the run but returned no snapshot ID. Check the run in your Bright Data dashboard before trying again.');
  }
  return run.data.snapshot_id;
}

async function getRun({ apiKey, snapshotId }: { apiKey: string; snapshotId: string }): Promise<ScraperRun> {
  const response = await brightDataClient.request({
    apiKey,
    method: HttpMethod.GET,
    path: `/datasets/v3/snapshot/${encodeURIComponent(snapshotId)}`,
    queryParams: { format: 'json' },
  });
  const status = runStatusSchema.safeParse(response.body).data?.status;
  if (response.status === 202 || (status && PENDING_STATUSES.includes(status))) {
    return toRun({ snapshotId, status: 'running', rows: [] });
  }
  if (status === 'failed') {
    throw new Error(`The scraper run ${snapshotId} failed. Check its inputs, then run the scraper again.`);
  }
  const rows = Array.isArray(response.body) ? response.body : [response.body];
  return toRun({ snapshotId, status: 'ready', rows: z.array(recordSchema).parse(rows) });
}

async function waitForRun({ apiKey, snapshotId, waitSeconds }: { apiKey: string; snapshotId: string; waitSeconds: number }): Promise<ScraperRun> {
  const deadline = Date.now() + waitSeconds * 1000;
  const running = toRun({ snapshotId, status: 'running', rows: [] });
  while (Date.now() + POLL_INTERVAL_MS <= deadline) {
    await brightDataClient.sleep(POLL_INTERVAL_MS);
    const run = await getRunUnlessUnavailable({ apiKey, snapshotId });
    if (run?.status === 'ready') {
      return run;
    }
  }
  return running;
}

async function getRunUnlessUnavailable({ apiKey, snapshotId }: { apiKey: string; snapshotId: string }): Promise<ScraperRun | null> {
  try {
    return await getRun({ apiKey, snapshotId });
  } catch (error) {
    if (brightDataClient.isTemporaryError(error)) {
      return null;
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(message.includes(snapshotId) ? message : `${message} The run was started as ${snapshotId}: read it with Get Scraper Results instead of running the scraper again.`);
  }
}

async function loadCatalog(): Promise<Scraper[]> {
  if (catalogCache && Date.now() - catalogCache.loadedAt < CATALOG_TTL_MS) {
    return catalogCache.scrapers;
  }
  const response = await httpClient.sendRequest<unknown>({ method: HttpMethod.GET, url: CATALOG_URL, timeout: 30000, retries: 1 });
  const { scrapers } = z.object({ scrapers: z.array(scraperSchema) }).parse(response.body);
  catalogCache = { scrapers, loadedAt: Date.now() };
  return scrapers;
}

function toRun({ snapshotId, status, rows }: { snapshotId: string; status: ScraperRun['status']; rows: ScraperRecord[] }): ScraperRun {
  const isError = (row: ScraperRecord) => Boolean(row['error'] || row['error_code']);
  const records = rows.filter((row) => !isError(row));
  const errors = rows.filter(isError);
  return { snapshot_id: snapshotId, status, record_count: records.length, error_count: errors.length, records, errors };
}

function toSearchWords(query: string): string[] {
  return query
    .toLowerCase()
    .split(/\s+/)
    .map((word) => (URL.canParse(word) ? new URL(word).hostname : word).replace(/^www\./, ''))
    .filter((word) => word.length > 0);
}

function scoreOf({ scraper, words }: { scraper: Scraper; words: string[] }): number {
  const name = `${scraper.name} ${scraper.dataset_id}`.toLowerCase();
  const points = words.map((word) => {
    const startsSiteName = scraper.domain.startsWith(word) || scraper.domain.includes(`.${word}`);
    return startsSiteName ? 2 : scraper.domain.includes(word) || name.includes(word) ? 1 : 0;
  });
  const matchesEveryWord = points.every((point) => point > 0);
  return points.reduce<number>((total, point) => total + point, matchesEveryWord ? 1 : 0);
}

function comparePopularity({ a, b }: { a: Scraper; b: Scraper }): number {
  const rankOf = (scraper: Scraper) => (POPULAR_DOMAINS.includes(scraper.domain) ? POPULAR_DOMAINS.indexOf(scraper.domain) : POPULAR_DOMAINS.length);
  return rankOf(a) - rankOf(b) || compareNames({ a, b });
}

function compareNames({ a, b }: { a: Scraper; b: Scraper }): number {
  return a.name.length - b.name.length || a.name.localeCompare(b.name);
}

function methodLabel(method: string): string {
  const label = method.replace(/_/g, ' ').replace(/\b(url|sku|upc|id)\b/g, (word) => word.toUpperCase());
  return `${label.charAt(0).toUpperCase()}${label.slice(1)}`;
}

let catalogCache: { scrapers: Scraper[]; loadedAt: number } | undefined;

const scraperSchema = z.object({
  dataset_id: z.string(),
  name: z.string().transform((name) => name.trim()),
  domain: z.string().catch(''),
  collection_methods: z.array(z.string()).catch([]),
});

const recordSchema = z.record(z.string(), z.unknown());

const inputFieldSchema = z.object({ name: z.string(), type: z.string().catch('text'), required: z.boolean().catch(false) });

const scraperMethodSchema = z.object({
  input_schema: z.array(inputFieldSchema).catch([]),
  sample_input: z.array(recordSchema).catch([]),
});

const scraperDetailsSchema = z.object({ id: z.string(), scrapers: z.record(z.string(), scraperMethodSchema) });

const runStatusSchema = z.object({ status: z.string() });

const CATALOG_URL = 'https://docs.brightdata.com/scrapers.json';

const CATALOG_TTL_MS = 60 * 60 * 1000;

const POLL_INTERVAL_MS = 5000;

const DISCOVER_PREFIX = 'discover_by_';

const PENDING_STATUSES = ['starting', 'running', 'building', 'collecting', 'digesting'];

const POPULAR_DOMAINS = ['amazon.com', 'linkedin.com', 'instagram.com', 'tiktok.com', 'youtube.com', 'google.com', 'facebook.com', 'x.com', 'reddit.com', 'walmart.com', 'zillow.com', 'indeed.com'];

export const brightDataScrapers = { findScrapers, getMethods, startRun, getRun, waitForRun, methodLabel };

export type InputField = z.infer<typeof inputFieldSchema>;

export type ScraperMethod = z.infer<typeof scraperMethodSchema>;

export type ScraperRecord = z.infer<typeof recordSchema>;

type Scraper = z.infer<typeof scraperSchema>;

type ScraperRun = {
  snapshot_id: string;
  status: 'ready' | 'running';
  record_count: number;
  error_count: number;
  records: ScraperRecord[];
  errors: ScraperRecord[];
};

type StartRunParams = {
  apiKey: string;
  scraperId: string;
  method: string;
  inputs: ScraperRecord[];
  limitPerInput: number;
};
