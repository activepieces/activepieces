import { createAction } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';
import { socialMediaStudioProps } from '../common/props';

export const listGmbLocations = createAction({
  auth: socialMediaStudioAuth,
  name: 'list_gmb_locations',
  classification: 'SEARCH',
  displayName: 'List Google Business Profile Locations',
  description:
    'Returns the locations of a connected Google Business Profile account.',
  audience: 'both',
  aiMetadata: {
    description:
      'List the locations of a Google Business Profile account. A Google Business Profile post goes to one location: set "Create Post"\'s metaData.gmbLocationId to a location\'s id (locations/…). Pass a location id as locationId to "Get Account Analytics" for that location alone. Snapchat is not supported in this posting connector release.',
    idempotent: true,
  },
  props: {
    accountId: socialMediaStudioProps.account({
      displayName: 'Account ID',
      required: true,
      description:
        'Google Business Profile account id from "List Connected Accounts" (or its provider id)',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'list_gmb_locations',
      values: context.propsValue,
      nullable: [],
      list: 'locations',
    });
  },
});
