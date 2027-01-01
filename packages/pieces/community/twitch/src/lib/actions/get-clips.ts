import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { twitchAuth } from '../auth';
import { HelixPage, twitchCommon } from '../common';

export const getClips = createAction({
  auth: twitchAuth,
  name: 'get_clips',
  displayName: 'Get Clips',
  description: 'List clips of a broadcaster or category, or get clips by ID.',
  classification: 'SEARCH',
  audience: 'both',
  aiMetadata: {
    description:
      'List Twitch clips. Give exactly one of: broadcaster_id (numeric user ID), game_id (category ID) or clip_ids (up to 100). Optionally restrict to clips created between started_at and ended_at (ISO 8601; Twitch defaults the end to one week after the start and ignores ended_at when started_at is missing). Returns clips[] with id, url, embed_url, broadcaster_id, broadcaster_name, creator_id, creator_name, video_id, game_id, language, title, view_count, created_at, thumbnail_url, duration (seconds), vod_offset and is_featured, plus count and next_cursor.',
    idempotent: true,
  },
  propertyGroups: [
    { key: 'find', display: 'section', label: 'Find clips by', icon: 'filter', props: ['info', 'broadcaster_id', 'game_id', 'clip_ids'] },
    { key: 'created', display: 'section', label: 'Created', icon: 'calendar', props: ['started_at', 'ended_at'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['limit'] },
  ],
  props: {
    info: Property.MarkDown({ value: 'Fill in exactly one of these fields.', variant: MarkdownVariant.INFO }),
    broadcaster_id: Property.ShortText({
      displayName: 'Channel ID',
      description: 'Numeric ID, from Get Users.',
      required: false,
      placeholder: '141981764',
    }),
    game_id: twitchCommon.props.categoryId({}),
    clip_ids: Property.Array({
      displayName: 'Clip IDs',
      description: 'Up to 100 IDs. The dates and limit below are then ignored.',
      required: false,
    }),
    started_at: Property.DateTime({
      displayName: 'Created After',
      description: 'Empty: any date.',
      required: false,
      width: 'half',
      placeholder: '2026-01-31T18:00Z',
    }),
    ended_at: Property.DateTime({
      displayName: 'Created Before',
      description: 'Ignored without Created After. Empty: one week after it.',
      required: false,
      width: 'half',
      placeholder: '2026-01-31T18:00Z',
    }),
    limit: twitchCommon.props.limit({ max: 1000 }),
  },
  outputSchema: {
    fields: [
      {
        key: 'clips',
        label: 'Clips',
        labelKey: 'title',
        listItems: [
          { key: 'id', label: 'Clip ID' },
          { key: 'url', label: 'URL', format: 'url' },
          { key: 'embed_url', label: 'Embed URL', format: 'url' },
          { key: 'broadcaster_id', label: 'Broadcaster ID' },
          { key: 'broadcaster_name', label: 'Broadcaster Name' },
          { key: 'creator_id', label: 'Creator ID' },
          { key: 'creator_name', label: 'Creator Name' },
          { key: 'video_id', label: 'Video ID' },
          { key: 'game_id', label: 'Category ID' },
          { key: 'language', label: 'Language' },
          { key: 'title', label: 'Title' },
          { key: 'view_count', label: 'View Count', format: 'number' },
          { key: 'created_at', label: 'Created At', format: 'datetime' },
          { key: 'thumbnail_url', label: 'Thumbnail URL', format: 'image' },
          { key: 'duration', label: 'Duration (seconds)', format: 'number' },
          { key: 'vod_offset', label: 'VOD Offset (seconds)', format: 'number' },
          { key: 'is_featured', label: 'Is Featured', format: 'boolean' },
        ],
      },
      { key: 'count', label: 'Count', format: 'number' },
      { key: 'next_cursor', label: 'Next Cursor' },
    ],
  },
  async run({ auth, propsValue }) {
    const broadcasterId = propsValue.broadcaster_id?.trim();
    const gameId = propsValue.game_id?.trim();
    const clipIds = twitchCommon.toStringList(propsValue.clip_ids);
    const given = [broadcasterId, gameId, clipIds.length > 0 ? 'ids' : undefined].filter(
      (value) => value !== undefined && value.length > 0
    );
    if (given.length !== 1) {
      throw new Error('Provide exactly one of Channel ID, Category ID or Clip IDs.');
    }
    if (clipIds.length > 0) {
      if (clipIds.length > 100) {
        throw new Error('Twitch accepts at most 100 clip IDs.');
      }
      const response = await twitchCommon.request<HelixPage<Record<string, unknown>>>({
        auth,
        method: HttpMethod.GET,
        path: '/clips',
        query: { id: clipIds },
      });
      const clips = response.body.data ?? [];
      return { clips, count: clips.length, next_cursor: null };
    }
    const startedAt = propsValue.started_at;
    const endedAt = propsValue.ended_at;
    if (startedAt && endedAt && new Date(startedAt).getTime() > new Date(endedAt).getTime()) {
      throw new Error('Created After must be earlier than Created Before.');
    }
    const limit = twitchCommon.validateLimit(propsValue.limit);
    const { items, nextCursor } = await twitchCommon.paginate<Record<string, unknown>>({
      auth,
      path: '/clips',
      query: {
        broadcaster_id: broadcasterId ? broadcasterId : undefined,
        game_id: gameId ? gameId : undefined,
        started_at: startedAt ? new Date(startedAt).toISOString() : undefined,
        ended_at: endedAt ? new Date(endedAt).toISOString() : undefined,
      },
      limit,
    });
    return { clips: items, count: items.length, next_cursor: nextCursor };
  },
});
