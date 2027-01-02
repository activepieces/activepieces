import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { conquerorAuth } from '../auth';
import { conquerorCommon } from '../common';

export const getAiSearchVisibilityAction = createAction({
  auth: conquerorAuth,
  name: 'get_ai_search_visibility',
  classification: 'READ',
  displayName: 'Get AI Search Visibility',
  description:
    'Gets brand mentions in ChatGPT and Google AI Overviews, with share of voice against competitors.',
  audience: 'both',
  aiMetadata: {
    description:
      'Returns how often a brand or domain is mentioned in ChatGPT and Google AI Overviews answers, with AI search volume per platform and, when competitors are given, share of voice against them. Use it to track AI search (GEO) visibility. Paid lookup billed to the workspace, plus one extra lookup per competitor; a retry is safe but billed again.',
    idempotent: true,
  },
  props: {
    project: conquerorCommon.projectDropdown,
    query: Property.ShortText({
      displayName: 'Brand or Domain',
      description:
        'Brand name, keyword or domain to look up, e.g. "Conqueror" or "conquerorapp.com".',
      required: true,
    }),
    competitors: Property.Array({
      displayName: 'Competitors',
      description:
        'Up to 5 competitor brands or domains to compare share of voice against, e.g. "Semrush". Each one is an extra paid lookup.',
      required: false,
    }),
    outputFormat: Property.StaticDropdown({
      displayName: 'Output Format',
      description:
        'Simplified returns one flat summary row. Raw returns the full API response, including monthly volume.',
      required: false,
      defaultValue: 'rows',
      options: {
        options: [
          { label: 'Simplified Summary (recommended)', value: 'rows' },
          { label: 'Raw API Response', value: 'raw' },
        ],
      },
    }),
  },
  async run(context) {
    const { project, query, competitors, outputFormat } = context.propsValue;
    const competitorList =
      competitors && competitors.length > 0
        ? conquerorCommon.toList({
            values: competitors,
            label: 'Competitors',
            max: 5,
          })
        : undefined;
    const response = await conquerorCommon.apiCall<AiVisibilityResponse>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: conquerorCommon.projectPath({
        projectId: project,
        suffix: '/ai-search/visibility',
      }),
      body: conquerorCommon.compact({ query, competitors: competitorList }),
    });
    if (outputFormat === 'raw') {
      return response;
    }
    const chatGpt = response.perPlatform?.find(
      (platform) => platform.platform === 'chat_gpt'
    );
    const google = response.perPlatform?.find(
      (platform) => platform.platform === 'google'
    );
    return {
      query: response.query ?? query,
      detected_target_type: response.detectedTargetType ?? null,
      resolved_target: response.resolvedTarget ?? null,
      fetched_at: response.fetchedAt ?? null,
      has_data: response.hasData ?? null,
      total_mentions: response.totalMentions ?? null,
      total_ai_search_volume: response.totalAiSearchVolume ?? null,
      chatgpt_status: chatGpt?.status ?? null,
      chatgpt_mentions: chatGpt?.mentions ?? null,
      chatgpt_ai_search_volume: chatGpt?.aiSearchVolume ?? null,
      google_ai_overview_status: google?.status ?? null,
      google_ai_overview_mentions: google?.mentions ?? null,
      google_ai_overview_ai_search_volume: google?.aiSearchVolume ?? null,
      share_of_voice: response.shareOfVoice
        ? response.shareOfVoice.entries
            .map(
              (entry) =>
                `${entry.label}: ${
                  entry.sharePct === null ? 'n/a' : `${entry.sharePct}%`
                }`
            )
            .join(', ')
        : null,
      cost_usd: response.usage?.costUsd ?? null,
    };
  },
});

type AiVisibilityResponse = {
  query?: string;
  detectedTargetType?: string;
  resolvedTarget?: string;
  fetchedAt?: string;
  hasData?: boolean;
  totalMentions?: number | null;
  totalAiSearchVolume?: number | null;
  perPlatform?: {
    platform: string;
    status: string;
    mentions: number | null;
    aiSearchVolume: number | null;
  }[];
  shareOfVoice?: {
    platforms: string[];
    entries: {
      label: string;
      isTarget: boolean;
      mentions: number | null;
      sharePct: number | null;
    }[];
  } | null;
  usage?: {
    costUsd: number;
  };
};
