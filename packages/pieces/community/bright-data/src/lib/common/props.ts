import { DropdownState, InputPropertyMap, Property } from '@activepieces/pieces-framework';
import { brightDataAuth } from '../auth';
import { brightDataClient, Product } from './client';
import { brightDataScrapers, InputField, ScraperMethod, ScraperRecord } from './scrapers';

function zone({ product }: { product: Product }) {
  return Property.Dropdown<string, false, typeof brightDataAuth>({
    displayName: 'Zone',
    description: 'Leave empty to use the default zone, created on first use.',
    required: false,
    advanced: true,
    auth: brightDataAuth,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return unavailable('Please connect your account first');
      }
      try {
        const zones = await brightDataClient.listZones({ apiKey: auth.secret_text });
        const names = zones.filter(({ type }) => ZONE_TYPES[product].includes(type)).map(({ name }) => name);
        return { disabled: false, placeholder: 'Default', options: names.map((name) => ({ label: name, value: name })) };
      } catch {
        return unavailable('Could not load your zones');
      }
    },
  });
}

function country({ description }: { description: string }) {
  return Property.ShortText({ displayName: 'Country', description, required: false, placeholder: 'us' });
}

function normalizeCountry(value: string | undefined): string | undefined {
  const code = value?.trim().toLowerCase();
  if (!code) {
    return undefined;
  }
  if (!/^[a-z]{2}$/.test(code)) {
    throw new Error(`"${value}" is not a country code. Use two letters, such as us, gb or de.`);
  }
  return code;
}

const scraper = Property.Dropdown<string, true, typeof brightDataAuth>({
  displayName: 'Scraper',
  description: 'Search by site or data type, such as "amazon reviews".',
  required: true,
  auth: brightDataAuth,
  refreshers: [],
  refreshOnSearch: true,
  options: async (_, { searchValue }) => {
    try {
      const scrapers = await brightDataScrapers.findScrapers({ query: searchValue ?? '', limit: 50 });
      return { disabled: false, options: scrapers.map(({ dataset_id, name, domain }) => ({ label: `${name} (${domain})`, value: dataset_id })) };
    } catch {
      return unavailable('Could not load the scrapers. Refresh to try again.');
    }
  },
});

const method = Property.Dropdown<string, true, typeof brightDataAuth>({
  displayName: 'Method',
  description: 'Collect reads the pages you list. Discover finds new records.',
  required: true,
  auth: brightDataAuth,
  refreshers: ['scraper'],
  options: async ({ auth, scraper }) => {
    if (!auth || typeof scraper !== 'string') {
      return unavailable('Please select a scraper first');
    }
    try {
      const methods = await brightDataScrapers.getMethods({ apiKey: auth.secret_text, scraperId: scraper });
      return { disabled: false, options: Object.keys(methods).map((name) => ({ label: brightDataScrapers.methodLabel(name), value: name })) };
    } catch {
      return unavailable('Could not load the methods. Refresh to try again.');
    }
  },
});

const inputs = Property.DynamicProperties({
  displayName: 'Inputs',
  description: 'What to scrape: an object with a "records" list, one item per page or search, using the fields of the chosen scraper and method.',
  required: true,
  auth: brightDataAuth,
  refreshers: ['scraper', 'method'],
  props: async ({ auth, scraper, method }): Promise<InputPropertyMap> => {
    if (!auth || typeof scraper !== 'string' || typeof method !== 'string') {
      return {};
    }
    const methods = await brightDataScrapers.getMethods({ apiKey: auth.secret_text, scraperId: scraper });
    const selected = methods[method];
    if (!selected) {
      return {};
    }
    return {
      records: Property.Array({
        displayName: 'Inputs',
        description: 'Add one item per page or search. All items run together as one job.',
        required: true,
        properties: Object.fromEntries(selected.input_schema.map((field) => [field.name, toProperty({ field, selected })])),
      }),
    };
  },
});

function toProperty({ field, selected }: { field: InputField; selected: ScraperMethod }) {
  const { type, required } = field;
  const displayName = brightDataScrapers.methodLabel(field.name);
  const description = exampleOf({ field, selected });
  switch (type) {
    case 'number':
      return Property.Number({ displayName, description, required });
    case 'boolean':
      return Property.Checkbox({ displayName, required });
    case 'date':
      return Property.DateTime({ displayName, description, required });
    case 'array':
    case 'object':
      return Property.LongText({ displayName, description: `A JSON ${type}. ${description ?? ''}`.trim(), required });
    default:
      return Property.ShortText({ displayName, description, required });
  }
}

function exampleOf({ field, selected }: { field: InputField; selected: ScraperMethod }): string | undefined {
  const sample = selected.sample_input.map((input) => input[field.name]).find((value) => value !== undefined && value !== null && value !== '');
  if (sample === undefined) {
    return undefined;
  }
  return `Example: ${typeof sample === 'string' ? sample : JSON.stringify(sample)}`;
}

function toInputs(value: unknown): ScraperRecord[] {
  const rows = isRecord(value) && 'records' in value ? value['records'] : value;
  const cleaned = (Array.isArray(rows) ? rows : [rows])
    .filter(isRecord)
    .map((row) => Object.fromEntries(Object.entries(row).flatMap(([key, entry]) => (isEmpty(entry) ? [] : [[key, parseIfJson(entry)]]))))
    .filter((row) => Object.keys(row).length > 0);
  if (cleaned.length === 0) {
    throw new Error('Add at least one input, such as {"records": [{"url": "https://..."}]}.');
  }
  return cleaned;
}

function parseIfJson(value: unknown): unknown {
  if (typeof value !== 'string' || !/^\s*[[{]/.test(value)) {
    return value;
  }
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}

function isRecord(value: unknown): value is ScraperRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function unavailable(placeholder: string): DropdownState<string> {
  return { disabled: true, placeholder, options: [] };
}

const ZONE_TYPES: Record<Product, string[]> = { serp: ['serp'], unblocker: ['unblocker'] };

export const brightDataProps = { zone, country, normalizeCountry, scraper, method, inputs, toInputs };
