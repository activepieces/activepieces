import { createAction, Property } from '@activepieces/pieces-framework';
import { switchyAuth } from '../auth';
import { switchyApi } from '../common/client';
import { switchyProps } from '../common/props';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

export const findLinksAction = createAction({
  auth: switchyAuth,
  name: 'find_links',
  displayName: 'Find Links',
  description: 'Search the short links of your workspace, newest first',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists short links of the Switchy workspace, newest first, with their short URL, destination, slug, clicks and creation date. The search text matches part of the destination URL, slug, title or name, ignoring case; domain and folder narrow the list. Returns at most 100 links and an empty list when nothing matches.',
    idempotent: true,
  },
  props: {
    search: Property.ShortText({
      displayName: 'Search Text',
      description: 'Finds links whose destination URL, slug, title or name contains this text. Leave empty to list the newest links.',
      required: false,
    }),
    domain: switchyProps.domain({ description: 'Only links on this domain. Leave empty for every domain.', required: false }),
    folderId: switchyProps.folder({ description: 'Only links in this folder. Leave empty for every folder.', advanced: false }),
    limit: Property.Number({
      displayName: 'Maximum Links',
      description: 'How many links to return, from 1 to 100.',
      required: false,
      defaultValue: DEFAULT_LIMIT,
    }),
  },
  async run({ auth, propsValue }) {
    const limit = switchyApi.integer(propsValue.limit) ?? DEFAULT_LIMIT;
    return switchyApi.findLinks({
      token: auth.secret_text,
      search: switchyApi.text(propsValue.search),
      domain: switchyApi.text(propsValue.domain),
      folderId: switchyApi.integer(propsValue.folderId),
      limit: Math.min(MAX_LIMIT, Math.max(1, limit)),
    });
  },
});
