import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { blotatoAuth } from '../common/auth';
import { blotatoApiCall, requireId } from '../common/client';

export const getPostStatus = createAction({
  auth: blotatoAuth,
  name: 'get_post_status',
  classification: 'READ',
  displayName: 'Get Post Status',
  description:
    'Check the publishing status and public URL of a submitted post.',
  audience: 'both',
  aiMetadata: {
    description:
      'Retrieves the current publishing status (scheduled, in-progress, published, or failed), public URL, and any error message for a postSubmissionId returned by Create Post. Idempotent read.',
    idempotent: true,
  },
  props: {
    postSubmissionId: Property.ShortText({
      displayName: 'Post Submission ID',
      description: 'The postSubmissionId returned by Create Post.',
      required: true,
    }),
  },
  async run(context) {
    const id = requireId(
      context.propsValue.postSubmissionId,
      'Post Submission ID',
    );
    const response = await blotatoApiCall<Record<string, unknown>>({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/posts/${encodeURIComponent(id)}`,
    });

    const status = response.body;
    if (!status || typeof status !== 'object') {
      throw new Error('Blotato did not return a valid post status record.');
    }

    return {
      id: String(status['postSubmissionId'] ?? id),
      ...status,
    };
  },
});
