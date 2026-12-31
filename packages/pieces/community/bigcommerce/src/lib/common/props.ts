import { Property } from '@activepieces/pieces-framework';
import { handleDropdownError, MAX_PAGE_SIZE } from './constants';
import { BigCommerceError, bigCommerceApiService, BigCommerceRecord } from './requests';
import { bigcommerceAuth } from './auth';

const MAX_DROPDOWN_PAGES = 20;
const PARALLEL_PAGES = 5;
const PAGE_TIMEOUT_MS = 10_000;
const LIST_BUDGET_MS = 50_000;
const RETRY_DELAY_MS = 1_000;

async function loadCustomerOptions({
  auth,
}: {
  auth: { storeHash: string; accessToken: string };
}) {
  const deadline = Date.now() + LIST_BUDGET_MS;
  const loadPage = (page: number) =>
    bigCommerceApiService.fetchCustomers({
      auth,
      query: { limit: MAX_PAGE_SIZE, page, sort: 'last_name:asc' },
      timeoutMs: Math.min(PAGE_TIMEOUT_MS, Math.max(1, Math.ceil((deadline - Date.now()) / 1_000)) * 1_000),
    });
  const loadPageWithRetry = async (page: number) => {
    try {
      return await loadPage(page);
    } catch (err) {
      const isWorthRetrying = err instanceof BigCommerceError && (err.status === 0 || err.status === 429 || err.status >= 500);
      if (!isWorthRetrying) throw err;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
      return await loadPage(page);
    }
  };
  const first = await loadPageWithRetry(1);
  const totalPages = first.meta?.pagination?.total_pages ?? 1;
  const customers = [...first.data];
  const lastPage = Math.min(totalPages, MAX_DROPDOWN_PAGES);
  for (let start = 2; start <= lastPage; start += PARALLEL_PAGES) {
    const pages = Array.from({ length: Math.min(PARALLEL_PAGES, lastPage - start + 1) }, (_, index) => start + index);
    const results = await Promise.all(pages.map(loadPageWithRetry));
    customers.push(...results.flatMap((result) => result.data));
  }
  const options = customers.map(toCustomerOption).filter((option) => option !== null);
  const uniqueOptions = [...new Map(options.map((option) => [option.value, option])).values()];
  return { options: uniqueOptions, truncated: totalPages > MAX_DROPDOWN_PAGES };
}

function toCustomerOption(user: BigCommerceRecord): { label: string; value: number } | null {
  const id = user['id'];
  if (typeof id !== 'number') return null;
  const fullName = [user['first_name'], user['last_name']]
    .filter((p): p is string => typeof p === 'string' && p.trim() !== '')
    .join(' ');
  const email = typeof user['email'] === 'string' ? user['email'] : '';
  const label = fullName && email ? `${fullName} (${email})` : fullName || email || String(id);
  return { label, value: id };
}

async function customerOptions({
  auth,
}: {
  auth: { props: { storeHash: string; accessToken: string } } | undefined;
}) {
  if (!auth) return handleDropdownError('Please connect your account first');
  try {
    const { options, truncated } = await loadCustomerOptions({ auth: auth.props });
    if (options.length === 0) {
      return handleDropdownError('No customers found');
    }
    return {
      disabled: false,
      options,
      placeholder: truncated
        ? `Showing ${options.length} customers, not all of them. Use Search Customer to find others by email.`
        : undefined,
    };
  } catch (error) {
    return handleDropdownError(
      `Failed to load customers: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

export const customerDropdown = ({ required }: { required: boolean }) =>
  Property.Dropdown({
    auth: bigcommerceAuth,
    displayName: 'Customer',
    description: 'Select the customer',
    required,
    refreshers: ['auth'],
    options: async ({ auth }) => customerOptions({ auth }),
  });

export const multiCustomerDropdown = ({ required }: { required: boolean }) =>
  Property.MultiSelectDropdown({
    auth: bigcommerceAuth,
    displayName: 'Customers',
    description: 'Select the customers',
    required,
    refreshers: ['auth'],
    options: async ({ auth }) => customerOptions({ auth }),
  });

export const pagingProps = {
  limit: Property.Number({
    displayName: 'Limit',
    description: `Number of results per page (1-${MAX_PAGE_SIZE}). Leave empty for the BigCommerce default of 50.`,
    required: false,
  }),
  page: Property.Number({
    displayName: 'Page',
    description: 'Page number to return, starting at 1. Leave empty for the first page.',
    required: false,
  }),
};

export const addressInputProps = {
  first_name: Property.ShortText({
    displayName: 'First Name',
    description: 'First name of the person at this address',
    placeholder: 'Jane',
    required: true,
  }),
  last_name: Property.ShortText({
    displayName: 'Last Name',
    description: 'Last name of the person at this address',
    placeholder: 'Doe',
    required: true,
  }),
  address1: Property.ShortText({
    displayName: 'Address Line 1',
    description: 'Street address',
    placeholder: '123 Main Street',
    required: true,
  }),
  city: Property.ShortText({
    displayName: 'City',
    description: 'City or town',
    placeholder: 'Austin',
    required: true,
  }),
  state_or_province: Property.ShortText({
    displayName: 'State/Province',
    description: 'Full state or province name',
    placeholder: 'Texas',
    required: true,
  }),
  postal_code: Property.ShortText({
    displayName: 'Postal Code',
    description: 'ZIP or postal code',
    placeholder: '78701',
    required: true,
  }),
  country_code: Property.ShortText({
    displayName: 'Country Code',
    description: 'Two-letter ISO 3166-1 alpha-2 country code',
    placeholder: 'US',
    required: true,
  }),
  address2: Property.ShortText({
    displayName: 'Address Line 2',
    description: 'Apartment, suite or unit (optional)',
    required: false,
  }),
  phone: Property.ShortText({
    displayName: 'Phone',
    description: 'Phone number for this address (optional)',
    required: false,
  }),
};
