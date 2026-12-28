import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { shortIoAiProps } from '../common/ai-props';
import { shortIoAuth } from '../common/auth';
import { shortIoClient } from '../common/client';
import { shortIoLinks } from '../common/links';
import { shortIoSchemas } from '../common/output-schemas';
import { shortIoStats } from '../common/stats';
import { shortIoValues } from '../common/values';

export const getTopLinksAction = createAction({
  auth: shortIoAuth,
  name: 'get_top_links',
  displayName: 'Get Top Links',
  description: 'Get the most-clicked link paths on a domain for a period.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Returns the most-clicked link paths on a Short.io domain for a period, ordered by clicks (descending), with the click count of each. Custom period needs start and end dates (YYYY-MM-DD). Read-only.',
    idempotent: true,
  },
  outputSchema: shortIoSchemas.topLinks,
  propertyGroups: [
    {
      key: 'report',
      display: 'section',
      label: 'Report',
      icon: 'calendar',
      props: ['domain', 'period', 'periodInfo', 'startDate', 'endDate'],
    },
    {
      key: 'options',
      display: 'section',
      label: 'Options',
      icon: 'sliders',
      props: ['tz', 'limit'],
    },
  ],
  props: {
    domain: { ...shortIoAiProps.domain(), placeholder: 'link.example.com' },
    period: shortIoAiProps.period('Pick Custom Date Range to set your own dates.'),
    periodInfo: Property.MarkDown({
      value: 'Start Date and End Date are for Custom Date Range only. Leave them empty otherwise.',
      variant: MarkdownVariant.INFO,
    }),
    startDate: {
      ...shortIoAiProps.startDate(),
      description: 'First day of the custom range, as YYYY-MM-DD.',
      placeholder: '2026-01-01',
      width: 'half',
    },
    endDate: {
      ...shortIoAiProps.endDate(),
      description: 'Last day of the custom range, as YYYY-MM-DD.',
      placeholder: '2026-01-31',
      width: 'half',
    },
    tz: {
      ...shortIoAiProps.timezone(),
      description: 'IANA name for day boundaries. Empty: UTC.',
      placeholder: 'America/New_York',
      width: 'half',
    },
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Links to return, up to 100. Empty: 10.',
      required: false,
      width: 'half',
      display: 'stepper',
      min: 1,
      max: 100,
      step: 1,
    }),
  },
  async run({ auth, propsValue }) {
    const limit = shortIoValues.optionalNumber({ value: propsValue.limit, label: 'Limit', min: 1, max: 100 }) ?? 10;
    const range = shortIoValues.statsRange({ period: propsValue.period, startDate: propsValue.startDate, endDate: propsValue.endDate });
    const tz = shortIoValues.validateTimezone(propsValue.tz);
    const domain = await shortIoLinks.resolveDomain({ auth, input: propsValue.domain });
    try {
      const response = await shortIoStats.statsQuery({
        auth,
        domainId: domain.id,
        report: 'top',
        body: shortIoValues.compact({ column: 'path', limit, tz, ...range }),
      });
      const items = (Array.isArray(response) ? response : []).filter(shortIoLinks.isRecord).map((row) => ({
        path: row['column'] ?? row['path'],
        clicks: Number(row['score'] ?? 0),
      }));
      return { items, count: items.length };
    } catch (error) {
      return shortIoClient.rethrowWithHint({ error, hints: { 400: 'Short.io rejected the statistics period.' } });
    }
  },
});
