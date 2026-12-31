import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { bitlinkPath, bitlyApiCall, normalizeBitlinkId } from '../common/client';
import { bitlyAuth } from '../common/auth';
import { bitlinkDropdown, groupGuid } from '../common/props';
import { bitlinkOutputSchema } from '../common/schemas';

export const archiveBitlinkAction = createAction({
  auth: bitlyAuth,
  name: 'archive_bitlink',
  classification: 'WRITE',
  displayName: 'Archive Bitlink',
  description: 'Archive a Bitlink in your Bitly account. Update Bitlink can restore it.',
  audience: 'human',
  aiMetadata: { description: 'Marks an existing Bitlink as archived in Bitly, identified by its Bitlink ID (e.g. bit.ly/xyz123). The short link may keep opening its destination, so do not use it to disable a link. Reversible with Update Bitlink. Idempotent: re-archiving an already-archived link leaves it archived.', idempotent: true },
  outputSchema: bitlinkOutputSchema,
  props: {
    group_guid: groupGuid,
    bitlink: bitlinkDropdown,
  },
  async run(context) {
    const id = normalizeBitlinkId(context.propsValue.bitlink);
    return bitlyApiCall({
      method: HttpMethod.PATCH,
      auth: context.auth.props,
      resourceUri: `/bitlinks/${bitlinkPath(id)}`,
      body: { archived: true },
      operation: 'archive Bitlink',
    });
  },
});
