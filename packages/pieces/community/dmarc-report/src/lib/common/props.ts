import { HttpMethod } from '@activepieces/pieces-common';
import { DynamicPropsValue, Property } from '@activepieces/pieces-framework';
import { dmarcReportAuth } from '../auth';
import { dmarcReportApi } from './client';

export const dmarcReportProps = {
  account: ({ description }: { description: string }) =>
    Property.Dropdown({
      auth: dmarcReportAuth,
      displayName: 'Account',
      description,
      required: true,
      refreshers: [],
      options: async ({ auth }) => accountOptions(auth?.secret_text),
    }),
  optionalAccount: ({ description }: { description: string }) =>
    Property.Dropdown({
      auth: dmarcReportAuth,
      displayName: 'Account',
      description,
      required: false,
      refreshers: [],
      options: async ({ auth }) => accountOptions(auth?.secret_text),
    }),
  domain: ({ description }: { description: string }) =>
    Property.Dropdown({
      auth: dmarcReportAuth,
      displayName: 'Domain',
      description,
      required: true,
      refreshers: ['accountId'],
      options: async ({ auth, accountId }) => {
        const account = dmarcReportApi.text(accountId);
        if (account === undefined) {
          return { options: [], disabled: true, placeholder: 'Please select an account first' };
        }
        return loadOptions({
          apiKey: auth?.secret_text,
          emptyText: 'This account has no domains yet. Add one in DMARC Report first.',
          load: async (apiKey) => {
            const body = await dmarcReportApi.call({
              apiKey,
              method: HttpMethod.GET,
              path: `${dmarcReportApi.accountPath({ accountId: account })}/domains.json`,
            });
            return dmarcReportApi.records(dmarcReportApi.isRecord(body) ? body['domains'] : undefined);
          },
          labelKey: 'address',
        });
      },
    }),
  period: ({ extraPresets }: { extraPresets: number[] }) =>
    Property.StaticDropdown({
      displayName: 'Period',
      description: 'The days to look at. Choose Custom dates to set your own start and end date.',
      required: true,
      defaultValue: 'last_30_days',
      options: {
        options: [
          ...[7, 10, 15, 30, ...extraPresets].map((days) => ({ label: `Last ${days} days`, value: `last_${days}_days` })),
          { label: 'Custom dates', value: CUSTOM_PERIOD },
        ],
      },
    }),
  customDates: () =>
    Property.DynamicProperties({
      auth: dmarcReportAuth,
      displayName: 'Custom Dates',
      required: false,
      refreshers: ['period'],
      props: async ({ period }): Promise<DynamicPropsValue> => {
        if (period !== CUSTOM_PERIOD) {
          return {};
        }
        return {
          startDate: Property.ShortText({
            displayName: 'Start Date',
            description: 'The first day to include, as YYYY-MM-DD, for example 2026-05-01.',
            required: true,
          }),
          endDate: Property.ShortText({
            displayName: 'End Date',
            description: 'The last day to include, as YYYY-MM-DD, for example 2026-05-31.',
            required: true,
          }),
        };
      },
    }),
  periodQuery,
};

function periodQuery({ period, customDates }: { period: unknown; customDates: unknown }): Record<string, string> {
  if (period !== CUSTOM_PERIOD) {
    return { filter: dmarcReportApi.text(period) ?? 'last_30_days' };
  }
  const dates = dmarcReportApi.isRecord(customDates) ? customDates : {};
  const start = dmarcReportApi.day(dates['startDate']);
  const end = dmarcReportApi.day(dates['endDate']);
  if (start === undefined || end === undefined) {
    throw new Error('Custom dates need a Start Date and an End Date written as YYYY-MM-DD, for example 2026-05-01.');
  }
  return { 'q[start_date]': start, 'q[end_date]': end };
}

function accountOptions(apiKey: string | undefined) {
  return loadOptions({
    apiKey,
    emptyText: 'No accounts found for this API token.',
    load: (key) => dmarcReportApi.accounts({ apiKey: key }),
    labelKey: 'title',
  });
}

async function loadOptions({
  apiKey,
  emptyText,
  load,
  labelKey,
}: {
  apiKey: string | undefined;
  emptyText: string;
  load: (apiKey: string) => Promise<Record<string, unknown>[]>;
  labelKey: string;
}) {
  if (apiKey === undefined) {
    return { options: [], disabled: true, placeholder: 'Please connect your account first' };
  }
  try {
    const options = (await load(apiKey)).flatMap((item) => {
      const value = dmarcReportApi.text(item['id']);
      return value === undefined ? [] : [{ label: dmarcReportApi.text(item[labelKey]) ?? value, value }];
    });
    return options.length === 0 ? { options, disabled: false, placeholder: emptyText } : { options, disabled: false };
  } catch (error) {
    return {
      options: [],
      disabled: true,
      placeholder: error instanceof Error ? error.message : 'DMARC Report could not be reached.',
    };
  }
}

const CUSTOM_PERIOD = 'custom';
