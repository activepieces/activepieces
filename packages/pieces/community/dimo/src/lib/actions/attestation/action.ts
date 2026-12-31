import { createAction } from '@activepieces/pieces-framework';
import { dimoAuth } from '../../auth';
import { DimoClient } from '../../common/helpers';
import { vehicleTokenIdInput } from '../../common/props';
import { HttpError } from '@activepieces/pieces-common';

const createVinVcAction = createAction({
	auth: dimoAuth,
	name: 'attestation-create-vin-vc',
	classification: 'WRITE',
	displayName: 'Create VIN Credential',
	description: 'Create a verifiable credential (VC) that proves the VIN of a vehicle.',
	audience: 'both',
	aiMetadata: { description: 'Generate a VIN Verifiable Credential (VIN VC) for a DIMO vehicle, identified by its numeric vehicle token ID. This is a minting/attestation call that produces a fresh signed credential each time, so it is not idempotent; use it when an agent needs an on-chain-verifiable attestation of a vehicle\'s VIN rather than just reading current VIN data.', idempotent: false },
	props: {
		vehicleTokenId: vehicleTokenIdInput,
	},
	async run(context) {
		const { clientId, apiKey, redirectUri } = context.auth.props;
		const { vehicleTokenId } = context.propsValue;

		const dimo = new DimoClient({
			clientId,
			apiKey,
			redirectUri,
		});
		try {
			const developerJwt = await dimo.getDeveloperJwt();

			const vehicleJwt = await dimo.getVehicleJwt({ developerJwt, tokenId: vehicleTokenId });

			const response = await dimo.createVinVC({ vehicleJwt, tokenId: vehicleTokenId });

			return response;
		} catch (err) {
			const message = (err as HttpError).message;
			throw new Error(message);
		}
	},
});

export const attestationApiActions = [createVinVcAction];
