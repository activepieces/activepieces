import { Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { argorantAuth } from '../auth';
import { argorantRequest } from './client';

type CampaignRow = { id: string; name: string; status?: string };
type ListRow = { list_id: number; name: string };
type StatusRow = { key: string; label?: string; name?: string };

async function loadCampaigns(apiKey: string): Promise<CampaignRow[]> {
  const res = await argorantRequest<{ campaigns: CampaignRow[] }>({
    apiKey,
    method: HttpMethod.GET,
    path: '/campaigns',
    query: { limit: 500 },
  });
  return res.campaigns ?? [];
}

function campaignDropdown<R extends boolean>({ required, description }: { required: R; description: string }) {
  return Property.Dropdown<string, R, typeof argorantAuth>({
    auth: argorantAuth,
    displayName: 'Campaign',
    description,
    required,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return { disabled: true, options: [], placeholder: 'Connect your Argorant account first.' };
      }
      try {
        const campaigns = await loadCampaigns(auth.secret_text);
        return {
          disabled: false,
          options: campaigns.map((c) => ({
            label: c.status ? `${c.name} (${c.status})` : c.name,
            value: c.id,
          })),
          placeholder: campaigns.length === 0 ? 'No campaigns found.' : undefined,
        };
      } catch {
        return { disabled: true, options: [], placeholder: 'Could not load campaigns. Check the connection.' };
      }
    },
  });
}

function listDropdown({ description }: { description: string }) {
  return Property.Dropdown<number, true, typeof argorantAuth>({
    auth: argorantAuth,
    displayName: 'List',
    description,
    required: true,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return { disabled: true, options: [], placeholder: 'Connect your Argorant account first.' };
      }
      try {
        const res = await argorantRequest<{ lists: ListRow[] }>({
          apiKey: auth.secret_text,
          method: HttpMethod.GET,
          path: '/lists',
          query: { limit: 100 },
        });
        const lists = res.lists ?? [];
        return {
          disabled: false,
          options: lists.map((l) => ({ label: l.name, value: l.list_id })),
          placeholder: lists.length === 0 ? 'No lists found.' : undefined,
        };
      } catch {
        return { disabled: true, options: [], placeholder: 'Could not load lists. Check the connection.' };
      }
    },
  });
}

function replyStatusDropdown() {
  return Property.Dropdown<string, true, typeof argorantAuth>({
    auth: argorantAuth,
    displayName: 'Status',
    description: 'The reply status (pipeline stage) to set.',
    required: true,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return { disabled: true, options: [], placeholder: 'Connect your Argorant account first.' };
      }
      try {
        const res = await argorantRequest<{ statuses?: StatusRow[] } | StatusRow[]>({
          apiKey: auth.secret_text,
          method: HttpMethod.GET,
          path: '/reply-statuses',
        });
        const rows = Array.isArray(res) ? res : res.statuses ?? [];
        return {
          disabled: false,
          options: rows.map((s) => ({ label: s.label ?? s.name ?? s.key, value: s.key })),
        };
      } catch {
        return { disabled: true, options: [], placeholder: 'Could not load statuses. Check the connection.' };
      }
    },
  });
}

const searchFilterProps = {
  q: Property.ShortText({
    displayName: 'Describe Who You Want',
    description: 'Plain text across name, title, company and description, e.g. "software companies selling to restaurants".',
    required: false,
  }),
  title: Property.ShortText({
    displayName: 'Job Titles',
    description: 'Comma means or. Knows abbreviations (CFO matches Chief Financial Officer).',
    required: false,
  }),
  seniority: Property.StaticMultiSelectDropdown({
    displayName: 'Seniority',
    required: false,
    options: {
      options: ['Owner', 'Founder', 'Partner', 'C-Level', 'VP', 'Director', 'Manager', 'Senior', 'Entry', 'Intern'].map(
        (v) => ({ label: v, value: v })
      ),
    },
  }),
  departments: Property.StaticMultiSelectDropdown({
    displayName: 'Departments',
    required: false,
    options: {
      options: [
        'Sales',
        'Marketing',
        'Engineering',
        'Product',
        'Finance',
        'Human Resources',
        'Operations',
        'Legal',
        'Customer Success',
        'IT',
        'Design',
        'Data',
        'Research',
        'Executive',
      ].map((v) => ({ label: v, value: v })),
    },
  }),
  industry: Property.ShortText({ displayName: 'Industry', description: 'One industry in plain words.', required: false }),
  keywords: Property.ShortText({
    displayName: 'Company Keywords',
    description: 'Comma-separated words that describe what the company does, e.g. fintech, freight forwarding.',
    required: false,
  }),
  company_domain: Property.ShortText({ displayName: 'Company Domains', description: 'Comma means or.', required: false }),
  country: Property.ShortText({
    displayName: 'Countries or Regions',
    description: 'Comma-separated, e.g. Germany, DACH, Nordics.',
    required: false,
  }),
  city: Property.ShortText({ displayName: 'Cities', description: 'Comma means or.', required: false }),
  employee_range: Property.StaticMultiSelectDropdown({
    displayName: 'Company Size',
    required: false,
    options: {
      options: ['1-10', '11-50', '51-200', '201-500', '501-1000', '1001-5000', '5001-10000', '10000+'].map((v) => ({
        label: v,
        value: v,
      })),
    },
  }),
};

type SearchFilterValues = {
  q?: string;
  title?: string;
  seniority?: string[];
  departments?: string[];
  industry?: string;
  keywords?: string;
  company_domain?: string;
  country?: string;
  city?: string;
  employee_range?: string[];
};

function toSearchFilters(values: SearchFilterValues): Record<string, string> {
  const out: Record<string, string> = {};
  const text: (keyof SearchFilterValues)[] = ['q', 'title', 'industry', 'keywords', 'company_domain', 'country', 'city'];
  for (const key of text) {
    const v = values[key];
    if (typeof v === 'string' && v.trim() !== '') {
      out[key] = v.trim();
    }
  }
  const multi: (keyof SearchFilterValues)[] = ['seniority', 'departments', 'employee_range'];
  for (const key of multi) {
    const v = values[key];
    if (Array.isArray(v) && v.length > 0) {
      out[key] = v.join(',');
    }
  }
  return out;
}

export const argorantProps = {
  campaignDropdown,
  listDropdown,
  replyStatusDropdown,
  searchFilterProps,
  toSearchFilters,
};
