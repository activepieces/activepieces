import {
  AuthenticationType,
  httpClient,
  HttpMethod,
  QueryParams,
} from '@activepieces/pieces-common';

export const TTHQ_BASE_URL = 'https://trainingtrackerhq.com/api/v1';

export interface TthqWorkspace {
  organizationId: string;
  organizationName: string;
  credentialId: string;
}

export interface TthqEmployee {
  id: string;
  employeeNumber?: string | null;
  name: string;
  email?: string | null;
  managerEmail?: string | null;
  department?: string | null;
  location?: string | null;
  role?: string | null;
  hireDate?: string | null;
  active?: number | boolean;
  updatedAt?: string;
}

export interface TthqTrainingProgram {
  id: string;
  name: string;
  description?: string | null;
  kind?: string | null;
  category?: string | null;
  validityMonths?: number | null;
  evidenceRequired?: number | boolean;
  externalProvider?: string | null;
  externalUrl?: string | null;
  active?: number | boolean;
  updatedAt?: string;
}

export interface TthqExpiringCertification {
  id: string;
  recordId: string;
  employeeId: string;
  employeeName: string;
  employeeEmail?: string | null;
  department?: string | null;
  location?: string | null;
  trainingItemId: string;
  trainingItemName: string;
  completedOn: string;
  expiresOn: string;
  certificateId?: string | null;
  provider?: string | null;
  daysUntilExpiry: number;
}

export interface TthqTrainingRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  trainingItemId: string;
  trainingItemName: string;
  completedOn: string;
  expiresOn?: string | null;
  certificateId?: string | null;
  provider?: string | null;
  notes?: string | null;
  approvalStatus: string;
}

export async function tthqRequest<T>({
  apiKey,
  method,
  path,
  queryParams,
  body,
}: {
  apiKey: string;
  method: HttpMethod;
  path: string;
  queryParams?: QueryParams;
  body?: unknown;
}): Promise<T> {
  const response = await httpClient.sendRequest<T>({
    method,
    url: `${TTHQ_BASE_URL}${path}`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token: apiKey,
    },
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    queryParams,
    body,
  });

  return response.body;
}
