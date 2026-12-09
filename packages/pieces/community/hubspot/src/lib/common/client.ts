import { Client } from '@hubspot/api-client';
import { getHubspotAccessToken, HubspotAuthValue } from '../auth';

const API_CALL_RETRIES = 3;
const LIMITER_OPTIONS = { minTime: 1000 / 9, maxConcurrent: 6 };

export function createHubspotClient(auth: HubspotAuthValue): Client {
	return new Client({
		accessToken: getHubspotAccessToken(auth),
		numberOfApiCallRetries: API_CALL_RETRIES,
		limiterOptions: LIMITER_OPTIONS,
	});
}
