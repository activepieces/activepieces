import { createAction, Property } from '@activepieces/pieces-framework';
import { arlGet } from '../common/client';

export const getVerificationAction = createAction({
	name: 'get_verification',
	displayName: 'Get Verification Result',
	description: 'Read the result of an ARL verification: pending, approved or rejected, with the signed proof.',
	props: {
		requestId: Property.ShortText({
			displayName: 'Request ID',
			description: 'The 0x request ID returned by Verify Code at a Commit.',
			required: true,
		}),
	},
	async run({ propsValue }) {
		const id = propsValue.requestId.trim();
		if (!/^0x[0-9a-fA-F]{64}$/.test(id)) throw new Error('Request ID must be 0x followed by 64 hex characters.');
		return await arlGet(`/verifications/${id}`);
	},
});
