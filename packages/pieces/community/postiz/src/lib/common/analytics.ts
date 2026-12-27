import { HttpMethod } from '@activepieces/pieces-common';
import { OutputSchema } from '@activepieces/pieces-framework';
import { postizApiCall, PostizAuth, postizPath, requireList, requirePositiveInteger } from './index';

async function fetchAnalytics({
  auth,
  segments,
  days,
}: {
  auth: PostizAuth;
  segments: string[];
  days: unknown;
}): Promise<MappedMetric[]> {
  const response = await postizApiCall<PostizMetric[] | { missing?: boolean }>({
    auth,
    method: HttpMethod.GET,
    path: postizPath({ segments: ['analytics', ...segments] }),
    queryParams: {
      date: String(requirePositiveInteger({ value: days, label: 'Lookback Days' })),
    },
  });
  if (response.body && !Array.isArray(response.body) && response.body.missing === true) {
    throw new Error('Postiz does not know which published post this is on the platform. Open the post in Postiz, connect it to the published post, then try again.');
  }
  return requireList<PostizMetric>({ value: response.body, label: 'metrics' }).map((metric) => ({
    metric: metric.label,
    total: metric.total ?? null,
    ratio: metric.ratio ?? false,
    percentage_change: metric.percentageChange ?? null,
    not_daily: metric.notDaily ?? false,
    daily_data: metric.data?.map((point) => `${point.date}:${point.total}`).join(', ') ?? null,
  }));
}

const analyticsOutputSchema: OutputSchema = {
  itemLabel: '{metric}',
  fields: [
    {
      key: 'metrics',
      label: 'Metrics',
      value: '',
      labelKey: 'metric',
      listItems: [
        { key: 'metric', label: 'Metric' },
        { key: 'total', label: 'Total', format: 'number' },
        { key: 'ratio', label: 'Total Is a 0-1 Ratio', format: 'boolean' },
        { key: 'percentage_change', label: 'Percentage Change', format: 'number' },
        { key: 'daily_data', label: 'Daily Data' },
        { key: 'not_daily', label: 'Data Is Not One Point per Day', format: 'boolean' },
      ],
    },
  ],
};

export { fetchAnalytics, analyticsOutputSchema };

type PostizMetric = {
  label: string;
  total?: number;
  ratio?: boolean;
  notDaily?: boolean;
  percentageChange?: number;
  data?: { date: string; total: number | string }[];
};

type MappedMetric = {
  metric: string;
  total: number | null;
  ratio: boolean;
  percentage_change: number | null;
  daily_data: string | null;
  not_daily: boolean;
};
