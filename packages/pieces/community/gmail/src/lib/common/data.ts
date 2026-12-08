import { FilesService } from '@activepieces/pieces-framework';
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

export async function parseStream(stream: any) {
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

export async function convertAttachment(
  attachments: Attachment[],
  files: FilesService
) {
  const promises = attachments.map(async (attachment) => {
    try {
      const fileName = attachment.filename ?? `attachment-${Date.now()}`;
      return {
        fileName,
        mimeType: attachment.contentType,
        size: attachment.size,
        data: await files.write({
          fileName: fileName,
          data: attachment.content,
        }),
      };
    } catch (error) {
      console.error(
        `Failed to process attachment: ${attachment.filename}`,
        error
      );
      return null;
    }
  });
  const results = await Promise.all(promises);
  return results.filter((result) => result !== null);
}

export function getFirstFiveOrAll(array: unknown[]) {
  if (array.length <= 5) {
    return array;
  } else {
    return array.slice(0, 5);
  }
}
