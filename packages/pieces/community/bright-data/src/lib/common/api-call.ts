import { z } from 'zod';
import { BRIGHT_DATA_API_URL, BRIGHT_DATA_REQUEST_URL } from './client';

function authHeaders({ apiKey, url }: { apiKey: string; url: unknown }): Record<string, string> {
  const target = z.union([z.string(), z.object({ url: z.string() }).transform((value) => value.url)]).catch('').parse(url).trim();
  const isAbsolute = /^[a-z][a-z0-9+.-]*:|^\/\//i.test(target);
  if (isAbsolute && (!URL.canParse(target) || ![BRIGHT_DATA_API_URL, BRIGHT_DATA_REQUEST_URL].includes(new URL(target).origin))) {
    throw new Error(`Custom API Call only sends your API key to ${BRIGHT_DATA_API_URL} and ${BRIGHT_DATA_REQUEST_URL}. Use a path such as /zone/get_active_zones, or a full URL that starts with one of them.`);
  }
  return { Authorization: `Bearer ${apiKey.trim()}` };
}

export const brightDataApiCall = { authHeaders };
