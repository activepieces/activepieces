import type { AppConnectionType } from '@activepieces/pieces-framework';

export type GoogleDocsAuthValue =
	| { type: AppConnectionType.OAUTH2; access_token: string }
	| { type: AppConnectionType.CUSTOM_AUTH; props: { serviceAccount: string; userEmail?: string } };

export type GoogleDocsServiceAccountKey = { client_email?: string; private_key?: string };

export type GoogleDocsCreatedDocument = { documentId: string; title?: string };

export type GoogleDocsApiError = {
	code?: number | string;
	message?: string;
	response?: { status?: number; data?: { error?: { message?: string } } };
};

export type { docs_v1 } from '@googleapis/docs';
export type { drive_v3 } from '@googleapis/drive';
