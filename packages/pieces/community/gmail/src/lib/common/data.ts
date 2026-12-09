import { FilesService, isNil, tryCatch } from '@activepieces/pieces-framework';
import {
  GmailLabel,
  GmailThread,
  GmailMessageFormat,
  GmailMessageResponse as GmailMessageList,
} from './models';
import {
  AuthenticationType,
  httpClient,
  HttpMethod,
} from '@activepieces/pieces-common';
import { Attachment, ParsedMail, simpleParser } from 'mailparser';
import { GmailAuthValue, getAccessToken } from '../auth';

interface GetMailProps {
  access_token: string;
  thread_id?: string;
  format: GmailMessageFormat;
}

export const GmailRequests = {
  getThread: async ({ access_token, format, thread_id }: GetMailProps) => {
    const response = await httpClient.sendRequest<GmailThread>({
      method: HttpMethod.GET,
      url: `https://gmail.googleapis.com/gmail/v1/users/me/threads/${thread_id}`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: access_token,
      },
      queryParams: {
        format,
      },
    });

    return response.body;
  },
  getLabels: async (authentication: GmailAuthValue) => {
    return await httpClient.sendRequest<{ labels: GmailLabel[] }>({
      method: HttpMethod.GET,
      url: `https://gmail.googleapis.com/gmail/v1/users/me/labels`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: await getAccessToken(authentication),
      },
    });
  },
  getRecentMessages: async (
    authentication: GmailAuthValue,
    maxResults = 20
  ) => {
    return await httpClient.sendRequest<GmailMessageList>({
      method: HttpMethod.GET,
      url: 'https://gmail.googleapis.com/gmail/v1/users/me/messages',
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: await getAccessToken(authentication),
      },
      queryParams: {
        maxResults: maxResults.toString(),
        q: 'in:inbox OR in:sent', // Get recent messages from inbox and sent
      },
    });
  },
  getRecentThreads: async (authentication: GmailAuthValue, maxResults = 15) => {
    return await httpClient.sendRequest<{
      threads: { id: string; snippet?: string }[];
    }>({
      method: HttpMethod.GET,
      url: 'https://gmail.googleapis.com/gmail/v1/users/me/threads',
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: await getAccessToken(authentication),
      },
      queryParams: {
        maxResults: maxResults.toString(),
        q: 'in:inbox OR in:sent', // Get recent threads from inbox and sent
      },
    });
  },
};

export async function parseRawMessage(raw: string) {
  const parsed = await parseStream(Buffer.from(raw, 'base64'));
  return { ...parsed, headers: Object.fromEntries(parsed.headers) };
}

export async function convertAttachment(
  attachments: Attachment[],
  files: FilesService
) {
  return Promise.all(
    attachments.map(async (attachment) => {
      const fileName = attachment.filename ?? `attachment-${Date.now()}`;
      const details = {
        fileName,
        mimeType: attachment.contentType,
        size: attachment.size,
      };
      const { data, error } = await tryCatch(() =>
        files.write({ fileName, data: attachment.content })
      );
      if (isNil(error)) {
        return { ...details, data };
      }
      if (isFileTooLargeError(error)) {
        return { ...details, data: null, error: error.message };
      }
      throw error;
    })
  );
}

export function getFirstFiveOrAll(array: unknown[]) {
  if (array.length <= 5) {
    return array;
  } else {
    return array.slice(0, 5);
  }
}

function parseStream(stream: Buffer) {
  return new Promise<ParsedMail>((resolve, reject) => {
    simpleParser(stream, (err, parsed) => {
      if (err) {
        reject(err);
      } else {
        resolve(parsed);
      }
    });
  });
}

function isFileTooLargeError(
  error: unknown
): error is { name: string; message: string } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    'message' in error &&
    typeof error.name === 'string' &&
    typeof error.message === 'string' &&
    FILE_TOO_LARGE_ERRORS.includes(error.name)
  );
}

const FILE_TOO_LARGE_ERRORS = ['FileSizeError', 'EngineFileTooLarge'];
