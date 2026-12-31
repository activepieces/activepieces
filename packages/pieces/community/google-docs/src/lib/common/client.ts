import { AuthenticationType, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { docs, docs_v1 } from '@googleapis/docs';
import { drive, drive_v3 } from '@googleapis/drive';
import { JWT, OAuth2Client } from 'google-auth-library';
import type { GoogleDocsAuthValue, GoogleDocsServiceAccountKey } from './types';

function baseUrl(): string {
	return 'https://docs.googleapis.com/v1';
}

async function createAuthClient({ auth }: { auth: GoogleDocsAuthValue }): Promise<OAuth2Client> {
	if (auth.type === AppConnectionType.CUSTOM_AUTH) {
		let serviceAccount: GoogleDocsServiceAccountKey;
		try {
			serviceAccount = JSON.parse(auth.props.serviceAccount);
		} catch {
			throw new Error('Invalid Service Account JSON Key. Please provide a valid JSON string.');
		}
		return new JWT({
			email: serviceAccount.client_email,
			key: serviceAccount.private_key,
			scopes: SCOPES,
			subject: auth.props.userEmail,
		});
	}
	const authClient = new OAuth2Client();
	authClient.setCredentials({ access_token: auth.access_token });
	return authClient;
}

async function create({ auth }: { auth: GoogleDocsAuthValue }): Promise<GoogleDocsSdk> {
	const authClient = await createAuthClient({ auth });
	return {
		docs: docs({ version: 'v1', auth: authClient }),
		drive: drive({ version: 'v3', auth: authClient }),
	};
}

async function getAccessToken({ auth }: { auth: GoogleDocsAuthValue }): Promise<string> {
	if (auth.type === AppConnectionType.CUSTOM_AUTH) {
		const googleClient = await createAuthClient({ auth });
		const response = await googleClient.getAccessToken();
		if (response.token) {
			return response.token;
		} else {
			throw new Error('Could not retrieve access token from service account json');
		}
	}
	return auth.access_token;
}

async function request<T>({ accessToken, method, path, body }: RequestParams & { accessToken: string }): Promise<T> {
	const response = await httpClient.sendRequest<T>({
		url: `${baseUrl()}${path}`,
		method,
		authentication: {
			type: AuthenticationType.BEARER_TOKEN,
			token: accessToken,
		},
		body,
	});
	return response.body;
}

const SCOPES = [
	'https://www.googleapis.com/auth/documents',
	'https://www.googleapis.com/auth/drive.readonly',
	'https://www.googleapis.com/auth/drive',
	'email',
];

export const googleDocsClient = { baseUrl, create, createAuthClient, getAccessToken, request, scopes: SCOPES };

type RequestParams = { method: HttpMethod; path: string; body?: unknown };

type GoogleDocsSdk = { docs: docs_v1.Docs; drive: drive_v3.Drive };
