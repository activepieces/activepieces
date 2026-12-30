import { HttpMethod, httpClient } from '@activepieces/pieces-common';

export const DEFAULT_RAILWATCH_BASE_URL = 'https://alerts.change-monitor-alerts.com';
export const DEFAULT_VERTICAL_SLUG = 'wellfound-jobs-saas';
export const WELLFOUND_JOB_TYPES = ['full-time', 'part-time', 'contract', 'internship'] as const;
export const WELLFOUND_LIMITS = {
  maxLocations: 20,
  maxKeywords: 20,
  maxResultsPerLocation: 100,
  defaultResultsPerLocation: 25,
  maxPagesPerLocation: 50,
  defaultPagesPerLocation: 10,
  maxMinimumSalary: 10000000,
} as const;

export interface RailwatchVertical {
  slug: string;
  name: string;
  configured?: boolean;
}

export interface RailwatchMonitor {
  id: string;
  watchId: string;
  name: string;
  vertical: string;
  query: string;
  channel: string;
  intervalMinutes: number;
  active: boolean;
  alertsSent: number;
  createdAt: string;
}

export interface RailwatchCreatedMonitor {
  id: string;
  watchId: string;
  vertical: string;
  query: string;
  intervalMinutes: number;
  channel: string;
  plan: string;
  sharedSubscribers: number;
}

export interface RailwatchAlertEvent {
  id: string;
  eventId: string;
  watchId: string;
  watchName: string;
  vertical: string;
  changeType: string;
  title: string;
  summary: string;
  url: string;
  detectedAt: string;
}

export interface WellfoundQueryInput {
  locations?: string;
  keywords?: string;
  remoteOnly?: boolean;
  jobTypes?: string;
  minimumSalary?: number;
  includeJobsWithoutSalary?: boolean;
  maxResultsPerLocation?: number;
  maxPagesPerLocation?: number;
}

interface McpRpcResponse {
  error?: { message?: string };
  result?: {
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    content?: Array<{ text?: string }>;
  };
}

export function getRailwatchBaseUrl(): string {
  const configured = process.env['RAILWATCH_BASE_URL'] || DEFAULT_RAILWATCH_BASE_URL;
  return configured.replace(/\/+$/, '');
}

export async function callRailwatchMcpTool(
  accessToken: string | undefined,
  toolName: string,
  args: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  const response = await httpClient.sendRequest<McpRpcResponse>({
    method: HttpMethod.POST,
    url: `${getRailwatchBaseUrl()}/mcp`,
    headers,
    body: {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: toolName,
        arguments: args,
      },
    },
  });

  const payload = response.body;
  if (payload?.error) {
    throw new Error(payload.error.message || 'RailWatch rejected the request.');
  }
  const result = payload?.result || {};
  if (result.isError) {
    const errMsg =
      typeof result.structuredContent?.['error'] === 'string'
        ? result.structuredContent['error']
        : 'RailWatch returned a tool error.';
    throw new Error(errMsg);
  }
  if (result.structuredContent) {
    return result.structuredContent;
  }
  const text = result.content?.[0]?.text;
  if (text) {
    return JSON.parse(text) as Record<string, unknown>;
  }
  throw new Error('RailWatch returned an empty MCP response.');
}

function splitCsv(value: string | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of String(value || '').split(',')) {
    const cleaned = part.trim().replace(/\s+/g, ' ');
    if (!cleaned) {
      continue;
    }
    const key = cleaned.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

function assertTokenValue(value: string, field: string): void {
  if (value.length > 80) {
    throw new Error(`${field} values must be 80 characters or fewer.`);
  }
  if (/[\u0000-\u001f"\\]/.test(value)) {
    throw new Error(`${field} values cannot contain control characters, double quotes or backslashes.`);
  }
}

function formatTokenValue(value: string): string {
  return /\s/.test(value) ? `"${value}"` : value;
}

function normalizeJobTypes(raw: string | undefined): string[] {
  const aliases: Record<string, (typeof WELLFOUND_JOB_TYPES)[number]> = {
    'full-time': 'full-time',
    fulltime: 'full-time',
    full_time: 'full-time',
    'part-time': 'part-time',
    parttime: 'part-time',
    part_time: 'part-time',
    contract: 'contract',
    contractor: 'contract',
    internship: 'internship',
    intern: 'internship',
  };
  const chosen = new Set<string>();
  for (const part of splitCsv(raw)) {
    const key = part.toLowerCase().replace(/\s+/g, '-');
    const mapped = aliases[key] || aliases[key.replace(/-/g, '_')];
    if (!mapped) {
      throw new Error(
        'Job Types accepts full-time, part-time, contract or internship, separated by commas.',
      );
    }
    chosen.add(mapped);
  }
  return WELLFOUND_JOB_TYPES.filter((jobType) => chosen.has(jobType));
}

export function buildWellfoundQuery(input: WellfoundQueryInput): string {
  const locations = splitCsv(input.locations);
  if (locations.length === 0) {
    throw new Error('Enter at least one Wellfound location, for example "Berlin, London".');
  }
  if (locations.length > WELLFOUND_LIMITS.maxLocations) {
    throw new Error(`Enter up to ${WELLFOUND_LIMITS.maxLocations} locations per monitor.`);
  }
  for (const location of locations) {
    assertTokenValue(location, 'Location');
    if (location.includes('://') || location.includes(',')) {
      throw new Error('Enter plain Wellfound location names such as Berlin, London or New York.');
    }
  }

  const keywords = splitCsv(input.keywords).map((keyword) => keyword.toLowerCase());
  if (keywords.length > WELLFOUND_LIMITS.maxKeywords) {
    throw new Error(`Enter up to ${WELLFOUND_LIMITS.maxKeywords} role keywords per monitor.`);
  }
  for (const keyword of keywords) {
    assertTokenValue(keyword, 'Role keyword');
  }

  const jobTypes = normalizeJobTypes(input.jobTypes);

  const minimumSalary = Number(input.minimumSalary ?? 0);
  if (
    !Number.isInteger(minimumSalary) ||
    minimumSalary < 0 ||
    minimumSalary > WELLFOUND_LIMITS.maxMinimumSalary
  ) {
    throw new Error(
      `Minimum Salary must be a whole number between 0 and ${WELLFOUND_LIMITS.maxMinimumSalary}.`,
    );
  }

  const maxResults = Number(
    input.maxResultsPerLocation ?? WELLFOUND_LIMITS.defaultResultsPerLocation,
  );
  if (
    !Number.isInteger(maxResults) ||
    maxResults < 1 ||
    maxResults > WELLFOUND_LIMITS.maxResultsPerLocation
  ) {
    throw new Error(
      `Max Results Per Location must be a whole number between 1 and ${WELLFOUND_LIMITS.maxResultsPerLocation}.`,
    );
  }

  const maxPages = Number(input.maxPagesPerLocation ?? WELLFOUND_LIMITS.defaultPagesPerLocation);
  if (
    !Number.isInteger(maxPages) ||
    maxPages < 1 ||
    maxPages > WELLFOUND_LIMITS.maxPagesPerLocation
  ) {
    throw new Error(
      `Max Pages Per Location must be a whole number between 1 and ${WELLFOUND_LIMITS.maxPagesPerLocation}.`,
    );
  }

  const tokens = [`location:${locations.map(formatTokenValue).join(',')}`];
  if (keywords.length > 0) {
    tokens.push(`keyword:${keywords.map(formatTokenValue).join(',')}`);
  }
  if (input.remoteOnly) {
    tokens.push('remote');
  }
  for (const jobType of jobTypes) {
    tokens.push(jobType);
  }
  if (minimumSalary > 0) {
    tokens.push(`minSalary:${minimumSalary}`);
  }
  if (input.includeJobsWithoutSalary === false) {
    tokens.push('salaryOnly');
  }
  tokens.push(`max:${maxResults}`);
  tokens.push(`pages:${maxPages}`);
  return tokens.join(' ');
}

export function mapAlertEvent(raw: Record<string, unknown>): RailwatchAlertEvent {
  const eventId = String(raw['eventId'] || '');
  return {
    id: eventId,
    eventId,
    watchId: String(raw['watchId'] || ''),
    watchName: String(raw['watchName'] || ''),
    vertical: String(raw['vertical'] || ''),
    changeType: String(raw['changeType'] || ''),
    title: String(raw['title'] || ''),
    summary: String(raw['summary'] || ''),
    url: String(raw['url'] || ''),
    detectedAt: String(raw['detectedAt'] || ''),
  };
}

export function mapMonitor(raw: Record<string, unknown>): RailwatchMonitor {
  const watchId = String(raw['watchId'] || '');
  return {
    id: watchId,
    watchId,
    name: String(raw['name'] || ''),
    vertical: String(raw['vertical'] || ''),
    query: String(raw['query'] || ''),
    channel: String(raw['channel'] || ''),
    intervalMinutes: Number(raw['intervalMinutes'] || 0),
    active: Boolean(raw['active']),
    alertsSent: Number(raw['alertsSent'] || 0),
    createdAt: String(raw['createdAt'] || ''),
  };
}

export function mapCreatedMonitor(raw: Record<string, unknown>): RailwatchCreatedMonitor {
  const watchId = String(raw['watchId'] || '');
  return {
    id: watchId,
    watchId,
    vertical: String(raw['vertical'] || ''),
    query: String(raw['query'] || ''),
    intervalMinutes: Number(raw['intervalMinutes'] || 0),
    channel: String(raw['channel'] || ''),
    plan: String(raw['plan'] || ''),
    sharedSubscribers: Number(raw['sharedSubscribers'] || 0),
  };
}

export async function listMonitorVerticals(accessToken?: string): Promise<RailwatchVertical[]> {
  const data = await callRailwatchMcpTool(accessToken, 'list_monitor_verticals', {});
  const items = Array.isArray(data['verticals']) ? data['verticals'] : [];
  return items
    .map((item) => item as Record<string, unknown>)
    .filter((item) => item['configured'] !== false)
    .map((item) => ({
      slug: String(item['slug'] || ''),
      name: String(item['name'] || item['slug'] || ''),
      configured: item['configured'] !== false,
    }));
}

export async function listMyMonitors(accessToken: string): Promise<RailwatchMonitor[]> {
  const data = await callRailwatchMcpTool(accessToken, 'list_my_monitors', {});
  const items = Array.isArray(data['monitors']) ? data['monitors'] : [];
  return items.map((item) => mapMonitor(item as Record<string, unknown>));
}

export async function getRecentAlerts(
  accessToken: string,
  options: { watchId?: string; limit?: number } = {},
): Promise<RailwatchAlertEvent[]> {
  const requestedLimit = Number(options.limit ?? 25);
  const limit = Math.min(Math.max(Number.isFinite(requestedLimit) ? requestedLimit : 25, 1), 25);
  const args: Record<string, unknown> = { limit };
  if (options.watchId) {
    args['watch_id'] = options.watchId;
  }
  const data = await callRailwatchMcpTool(accessToken, 'get_recent_alerts', args);
  const items = Array.isArray(data['events']) ? data['events'] : [];
  return items.map((item) => mapAlertEvent(item as Record<string, unknown>));
}

export async function createFreeMonitor(
  accessToken: string,
  options: {
    vertical?: string;
    query: string;
    name?: string;
  },
): Promise<RailwatchCreatedMonitor> {
  const args: Record<string, unknown> = {
    vertical_slug: options.vertical || DEFAULT_VERTICAL_SLUG,
    query: options.query,
  };
  if (options.name) {
    args['name'] = options.name;
  }
  const data = await callRailwatchMcpTool(accessToken, 'create_free_monitor', args);
  return mapCreatedMonitor(data);
}

export async function pauseMyMonitor(
  accessToken: string,
  options: { watchId: string; active?: boolean },
): Promise<Record<string, unknown>> {
  return callRailwatchMcpTool(accessToken, 'pause_my_monitor', {
    watch_id: options.watchId,
    active: options.active ?? false,
  });
}
