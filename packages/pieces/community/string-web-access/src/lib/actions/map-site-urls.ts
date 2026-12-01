import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { stringWebAccessAuth } from '../auth';
import { stringWebAccessClient, StringWebAccessError } from '../common/client';

export const mapSiteUrls = createAction({
  auth: stringWebAccessAuth,
  name: 'map_site_urls',
  classification: 'WRITE',
  displayName: 'Map Site URLs',
  description: 'Crawl a site from a start URL and return the URLs it found.',
  audience: 'both',
  aiMetadata: {
    description:
      'Starts a crawl job from one URL that follows links on the same hostname, waits for it, and returns every URL found with its depth and status code. The job is billed per page and its spend is capped at the quoted price, or at Budget when set. Use it to list the pages of a site before fetching them; use Fetch URL to read one page. Each call starts and pays for a new crawl.',
    idempotent: false,
  },
  props: {
    url: Property.ShortText({
      displayName: 'Start URL',
      description: 'Where the crawl starts, for example `https://example.com/docs`. It stays on this hostname.',
      required: true,
    }),
    maxPages: Property.Number({
      displayName: 'Max Pages',
      description: 'The most pages to crawl, from 1 to 10,000.',
      required: false,
      defaultValue: 100,
    }),
    maxDepth: Property.Number({
      displayName: 'Max Depth',
      description: 'How many links away from the start URL to follow, from 1 to 100.',
      required: false,
      defaultValue: 2,
    }),
    pathPrefix: Property.ShortText({
      displayName: 'Path Prefix',
      description: 'Only crawl URLs whose path starts with this, for example `/blog`.',
      required: false,
    }),
    useSitemap: Property.Checkbox({
      displayName: 'Also Read sitemap.xml',
      description: "Also start from the site's /sitemap.xml. Costs one more page and finds pages that links miss.",
      required: false,
      defaultValue: false,
    }),
    budgetUsd: Property.Number({
      displayName: 'Budget (USD)',
      description: 'The most this crawl may spend. Leave empty to cap it at the quoted price.',
      required: false,
    }),
    maxWaitSeconds: Property.Number({
      displayName: 'Max Wait (seconds)',
      description:
        'How long to wait for the crawl, from 10 to 600. If it is still running then, the step returns the URLs found so far with the job ID.',
      required: false,
      defaultValue: 300,
    }),
  },
  async run(context) {
    const { propsValue } = context;
    const apiKey = context.auth.secret_text;
    const maxPages = optionalInteger({ value: propsValue.maxPages, name: 'Max Pages', min: 1, max: 10_000 });
    const maxDepth = optionalInteger({ value: propsValue.maxDepth, name: 'Max Depth', min: 1, max: 100 });
    const maxWaitSeconds = optionalInteger({ value: propsValue.maxWaitSeconds, name: 'Max Wait', min: 10, max: 600 }) ?? 300;
    const budgetUsd = propsValue.budgetUsd ?? null;
    if (budgetUsd !== null && budgetUsd < 0.0001) {
      throw new Error('Budget (USD) must be at least 0.0001.');
    }

    const quote = await stringWebAccessClient.request<unknown>({
      apiKey,
      method: HttpMethod.POST,
      path: '/sitemap',
      operation: 'crawl quote',
      body: {
        url: propsValue.url,
        ...(maxPages !== null ? { maxPages } : {}),
        ...(maxDepth !== null ? { maxDepth } : {}),
        ...(propsValue.pathPrefix ? { pathPrefix: propsValue.pathPrefix } : {}),
        ...(propsValue.useSitemap ? { useSitemap: true } : {}),
        ...(budgetUsd !== null ? { budgetUsd } : {}),
      },
    });
    const quoteBody = stringWebAccessClient.isRecord(quote.body) ? quote.body : {};
    const jobId = stringWebAccessClient.readString({ record: quoteBody, key: 'jobId' });
    if (jobId === null) {
      throw new Error('String Web Access did not return a crawl job ID.');
    }

    const approvedStatus = await approveJob({ apiKey, jobId });
    const job = TERMINAL_STATUSES.includes(approvedStatus)
      ? await readJob({ apiKey, jobId })
      : await waitForJob({ apiKey, jobId, deadline: Date.now() + maxWaitSeconds * 1000 });
    if (job.status === 'failed') {
      throw new Error(`The crawl failed${job.errorMessage ? `: ${job.errorMessage}.` : '.'} Job ID: ${jobId}.`);
    }

    const urls = await collectUrls({ apiKey, jobId });
    const estimatedCost = stringWebAccessClient.readString({ record: quoteBody, key: 'estimatedCostUsd' });
    return {
      job_id: jobId,
      status: job.status,
      complete: job.status === 'completed',
      estimated_cost_usd: estimatedCost === null ? null : Number(estimatedCost),
      url_count: urls.length,
      urls,
    };
  },
});

async function approveJob({ apiKey, jobId }: { apiKey: string; jobId: string }): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await stringWebAccessClient.request<unknown>({
        apiKey,
        method: HttpMethod.POST,
        path: `/sitemap/${encodeURIComponent(jobId)}/approve`,
        operation: 'crawl approval',
      });
      const body = stringWebAccessClient.isRecord(response.body) ? response.body : {};
      return stringWebAccessClient.readString({ record: body, key: 'status' }) ?? 'running';
    } catch (error) {
      if (!(error instanceof StringWebAccessError && error.status === 409) || attempt >= MAX_APPROVE_ATTEMPTS) {
        throw error;
      }
    }
  }
}

async function waitForJob({ apiKey, jobId, deadline }: { apiKey: string; jobId: string; deadline: number }): Promise<JobState> {
  let job: JobState = { status: 'running', errorMessage: null };
  while (Date.now() < deadline) {
    await wait({ ms: Math.min(POLL_INTERVAL_MS, Math.max(deadline - Date.now(), 0)) });
    job = await readJob({ apiKey, jobId });
    if (TERMINAL_STATUSES.includes(job.status)) {
      return job;
    }
  }
  return job;
}

async function readJob({ apiKey, jobId }: { apiKey: string; jobId: string }): Promise<JobState> {
  try {
    const response = await stringWebAccessClient.request<unknown>({
      apiKey,
      method: HttpMethod.GET,
      path: `/sitemap/${encodeURIComponent(jobId)}`,
      operation: 'crawl status',
    });
    const body = stringWebAccessClient.isRecord(response.body) ? response.body : {};
    return {
      status: stringWebAccessClient.readString({ record: body, key: 'status' }) ?? 'running',
      errorMessage: stringWebAccessClient.readString({ record: body, key: 'errorMessage' }),
    };
  } catch (error) {
    if (error instanceof StringWebAccessError && error.status === 409) {
      return { status: await approveJob({ apiKey, jobId }), errorMessage: null };
    }
    throw error;
  }
}

async function collectUrls({ apiKey, jobId }: { apiKey: string; jobId: string }): Promise<MappedUrl[]> {
  const collected: MappedUrl[] = [];
  for (let offset = 0; ; offset += URL_PAGE_SIZE) {
    const response = await stringWebAccessClient.request<unknown>({
      apiKey,
      method: HttpMethod.GET,
      path: `/sitemap/${encodeURIComponent(jobId)}/urls`,
      queryParams: { limit: String(URL_PAGE_SIZE), offset: String(offset) },
      operation: 'crawl results',
    });
    const body = stringWebAccessClient.isRecord(response.body) ? response.body : {};
    const page = Array.isArray(body['urls']) ? body['urls'].filter(stringWebAccessClient.isRecord).map(toMappedUrl) : [];
    collected.push(...page);
    const total = stringWebAccessClient.readNumber({ record: body, key: 'total' }) ?? 0;
    if (page.length < URL_PAGE_SIZE || collected.length >= total) {
      return collected;
    }
  }
}

function toMappedUrl(entry: Record<string, unknown>): MappedUrl {
  return {
    url: stringWebAccessClient.readString({ record: entry, key: 'url' }),
    status_code: stringWebAccessClient.readNumber({ record: entry, key: 'statusCode' }),
    depth: stringWebAccessClient.readNumber({ record: entry, key: 'depth' }),
    parent_url: stringWebAccessClient.readString({ record: entry, key: 'parentUrl' }),
    source_type: stringWebAccessClient.readString({ record: entry, key: 'sourceType' }),
    error: stringWebAccessClient.readString({ record: entry, key: 'error' }),
  };
}

function optionalInteger({
  value,
  name,
  min,
  max,
}: {
  value: number | undefined | null;
  name: string;
  min: number;
  max: number;
}): number | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be a whole number from ${min} to ${max}.`);
  }
  return value;
}

function wait({ ms }: { ms: number }): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const POLL_INTERVAL_MS = 5_000;
const URL_PAGE_SIZE = 5_000;
const MAX_APPROVE_ATTEMPTS = 3;
const TERMINAL_STATUSES = ['completed', 'failed', 'canceled', 'token_cap_exceeded'];

type JobState = {
  status: string;
  errorMessage: string | null;
};

type MappedUrl = {
  url: string | null;
  status_code: number | null;
  depth: number | null;
  parent_url: string | null;
  source_type: string | null;
  error: string | null;
};
