import { isNil } from '@activepieces/pieces-framework';
import {
  ImapFlow,
  type CopyResponseObject,
  type FetchMessageObject,
  type ListResponse,
  type MailboxLockObject,
} from 'imapflow';
import { type Attachment, type ParsedMail, simpleParser } from 'mailparser';
import dayjs from 'dayjs';

import { type ImapAuth } from './auth';
import { DEFAULT_LOOKBACK_HOURS } from './constants';
import {
  type ImapClientError,
  ImapConnectionRefusedError,
  ImapHostNotFoundError,
  ImapSslPacketLengthTooLongError,
  ImapConnectionTimeoutError,
  ImapAuthenticationError,
  ImapCertificateError,
  ImapError,
  ImapMailboxNotFoundError,
  ImapConnectionLostError,
  ImapEmailNotFoundError,
} from './errors';
import {
  assertFolderExists,
  assertUidPlusForDelete,
  transferMessages,
} from './message';

type Message = {
  data: Omit<ParsedMail, 'html'> & { html: string | null; uid: number };
  epochMilliSeconds: number;
};

function buildImapClient(auth: ImapAuth): ImapFlow {
  const host = auth.props.host.trim();
  if (host === '') {
    throw new ImapHostNotFoundError();
  }
  const imapConfig = {
    host,
    port: auth.props.port,
    secure: auth.props.tls,
    auth: { user: auth.props.username.trim(), pass: auth.props.password },
    tls: { rejectUnauthorized: auth.props.validateCertificates },
  };

  return new ImapFlow({ ...imapConfig, logger: false });
}

async function confirmEmailExists(
  imapClient: ImapFlow,
  uid: number
): Promise<void> {
  const searchResult = await imapClient.search(
    { uid: uid.toString() },
    { uid: true }
  );

  if (searchResult === false) {
    throw new ImapError('The server rejected the search for the email.');
  }

  if (searchResult.length === 0) {
    throw new ImapEmailNotFoundError();
  }
}

function detectMissingMailbox(error: unknown): void {
  if (
    error &&
    typeof error === 'object' &&
    'mailboxMissing' in error &&
    (error as { mailboxMissing: boolean }).mailboxMissing
  ) {
    throw new ImapMailboxNotFoundError();
  }
}

async function copyEmail<T extends { success: boolean; newUid?: number }>({
  auth,
  sourceMailbox,
  targetMailbox,
  uid,
}: {
  auth: ImapAuth;
  sourceMailbox: string;
  targetMailbox: string;
  uid: number;
}): Promise<T> {
  return (await performMailboxOperation(
    auth,
    sourceMailbox,
    async (imapClient) => {
      await assertFolderExists({ client: imapClient, path: targetMailbox });
      await confirmEmailExists(imapClient, uid);

      const result: false | CopyResponseObject = await imapClient.messageCopy(
        { uid: uid.toString() },
        targetMailbox,
        { uid: true }
      );

      if (!result) {
        throw new ImapError('Failed to copy email.');
      }

      const newUid = result.uidMap?.get(uid);
      return { success: true, newUid };
    }
  )) as T;
}

async function deleteEmail<T extends { success: boolean }>({
  auth,
  mailbox,
  uid,
}: {
  auth: ImapAuth;
  mailbox: string;
  uid: number;
}): Promise<T> {
  return (await performMailboxOperation(
    auth,
    mailbox,
    async (imapClient) => {
      assertUidPlusForDelete({ client: imapClient });
      await confirmEmailExists(imapClient, uid);
      const deleted = await imapClient.messageDelete(
        { uid: uid.toString() },
        { uid: true }
      );
      if (!deleted) {
        throw new ImapError('The server refused to delete the email.');
      }
      const remaining = await imapClient.search(
        { uid: uid.toString() },
        { uid: true }
      );
      if (remaining === false || remaining.length > 0) {
        throw new ImapError('The email is still present after the delete.');
      }

      return { success: true };
    },
    { readOnly: false }
  )) as T;
}

async function fetchEmails({
  auth,
  lastPoll,
  lastPollUids,
  mailbox,
}: {
  auth: ImapAuth;
  lastPoll: number;
  lastPollUids: number[];
  mailbox: string;
}): Promise<Message[]> {
  return performMailboxOperation(auth, mailbox, async (imapClient) => {
    const after =
      lastPoll === 0
        ? dayjs().subtract(DEFAULT_LOOKBACK_HOURS, 'hour').valueOf()
        : lastPoll;
    const candidates = await imapClient.fetchAll(
      { since: dayjs(after).subtract(1, 'day').toDate() },
      { uid: true, internalDate: true }
    );
    const newUids = candidates
      .filter((message) => {
        const arrivedAt = arrivalEpoch(message);
        return (
          isNil(arrivedAt) ||
          isNewArrival({ arrivedAt, uid: message.uid, after, lastPollUids })
        );
      })
      .map((message) => message.uid);
    if (newUids.length === 0) {
      return [];
    }

    const messages: Message[] = [];
    for await (const message of imapClient.fetch(
      newUids.join(','),
      { uid: true, internalDate: true, source: true },
      { uid: true }
    )) {
      if (isNil(message.source)) {
        continue;
      }
      const parsed = await simpleParser(message.source);
      const arrivedAt = arrivalEpoch(message) ?? parsed.date?.getTime();
      if (
        isNil(arrivedAt) ||
        !isNewArrival({ arrivedAt, uid: message.uid, after, lastPollUids })
      ) {
        continue;
      }
      messages.push({
        data: {
          ...parsed,
          html: parsed.html === false ? null : parsed.html,
          uid: message.uid,
        },
        epochMilliSeconds: arrivedAt,
      });
    }
    return messages;
  });
}

function isNewArrival({
  arrivedAt,
  uid,
  after,
  lastPollUids,
}: {
  arrivedAt: number;
  uid: number;
  after: number;
  lastPollUids: number[];
}): boolean {
  return arrivedAt > after || (arrivedAt === after && !lastPollUids.includes(uid));
}

function arrivalEpoch(message: FetchMessageObject): number | undefined {
  return isNil(message.internalDate)
    ? undefined
    : dayjs(message.internalDate).valueOf();
}

async function fetchMailboxes<T extends ListResponse[]>(
  auth: ImapAuth
): Promise<T> {
  return (await performImapOperation(auth, async (imapClient) => {
    return await imapClient.list();
  })) as T;
}

async function moveEmail<T extends { success: boolean; newUid?: number }>({
  auth,
  sourceMailbox,
  targetMailbox,
  uid,
}: {
  auth: ImapAuth;
  sourceMailbox: string;
  targetMailbox: string;
  uid: number;
}): Promise<T> {
  return (await performMailboxOperation(
    auth,
    sourceMailbox,
    async (imapClient) => {
      await assertFolderExists({ client: imapClient, path: targetMailbox });
      await confirmEmailExists(imapClient, uid);

      const result = await transferMessages({
        client: imapClient,
        uids: [uid],
        target: targetMailbox,
        mode: 'move',
      });

      const newUid = result.uidMap?.get(uid);
      return { success: true, newUid };
    },
    { readOnly: false }
  )) as T;
}

async function performImapOperation<T>(
  auth: ImapAuth,
  callback: (imapClient: ImapFlow) => Promise<T>
): Promise<T> {
  let imapClient: ImapFlow | null = null;

  try {
    imapClient = buildImapClient(auth);
    await imapClient.connect();
    return await callback(imapClient);
  } catch (error) {
    const imapError = error as ImapClientError;

    if (imapError.code === 'ECONNREFUSED') {
      throw new ImapConnectionRefusedError();
    } else if (imapError.code === 'ENOTFOUND') {
      throw new ImapHostNotFoundError();
    } else if (imapError.code === 'ETIMEDOUT') {
      throw new ImapConnectionTimeoutError();
    } else if (imapError.code === 'ERR_SSL_PACKET_LENGTH_TOO_LONG') {
      throw new ImapSslPacketLengthTooLongError();
    } else if (
      imapError.responseText?.includes('AUTH') ||
      ('authenticationFailed' in imapError && imapError.authenticationFailed === true)
    ) {
      throw new ImapAuthenticationError();
    } else if (imapError.message?.includes('IMAP connection')) {
      throw new ImapConnectionLostError();
    } else if (imapError.message?.includes('certificate')) {
      throw new ImapCertificateError();
    } else if (imapError instanceof ImapError) {
      throw imapError;
    } else if (
      imapError.code === 'NotFound' ||
      ('mailboxMissing' in imapError && imapError.mailboxMissing === true)
    ) {
      throw new ImapMailboxNotFoundError();
    }

    throw new ImapError(
      imapError.responseText ||
        imapError.message ||
        'Failed to perform IMAP operation'
    );
  } finally {
    try {
      if (imapClient?.usable) {
        await imapClient.logout();
      }
    } catch (e) {
      // Ignore logout errors during cleanup
    }
  }
}

async function performMailboxOperation<T>(
  auth: ImapAuth,
  mailbox: string,
  callback: (imapClient: ImapFlow) => Promise<T>,
  options: { readOnly?: boolean } = {}
) {
  const { readOnly = true } = options;
  return (await performImapOperation(auth, async (imapClient) => {
    let lock: MailboxLockObject | null = null;

    try {
      lock = await imapClient.getMailboxLock(mailbox, { readOnly: readOnly });
      return await callback(imapClient);
    } catch (error) {
      detectMissingMailbox(error);
      throw error;
    } finally {
      try {
        lock?.release();
      } catch (e) {
        // Ignore lock release errors during cleanup
      }
    }
  })) as T;
}

async function setEmailReadStatus<T extends { success: true }>({
  auth,
  mailbox,
  uid,
  markAsRead,
}: {
  auth: ImapAuth;
  mailbox: string;
  uid: number;
  markAsRead: boolean;
}): Promise<T> {
  return (await performMailboxOperation(
    auth,
    mailbox,
    async (imapClient) => {
      await confirmEmailExists(imapClient, uid);

      if (markAsRead) {
        await imapClient.messageFlagsAdd({ uid: uid.toString() }, ['\\Seen'], { uid: true });
      } else {
        await imapClient.messageFlagsRemove({ uid: uid.toString() }, ['\\Seen'], { uid: true });
      }

      return { success: true };
    },
    { readOnly: false }
  )) as T;
}

export {
  // Types
  type Attachment,
  type Message,

  // Helper functions
  performImapOperation,
  performMailboxOperation,

  // Email actions
  copyEmail,
  deleteEmail,
  fetchEmails,
  moveEmail,
  setEmailReadStatus,

  // Mailbox actions
  fetchMailboxes,
};
