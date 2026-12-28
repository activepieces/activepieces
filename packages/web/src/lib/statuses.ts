import { AppConnectionStatus } from '@activepieces/shared';
import { t } from 'i18next';

function ofGroup({
  online,
  inUse,
}: {
  online: number;
  inUse: boolean;
}): WorkerHealth {
  if (online > 0) {
    return WorkerHealth.ONLINE;
  }
  return inUse ? WorkerHealth.OFFLINE : WorkerHealth.EMPTY;
}

function ofConnection(status: AppConnectionStatus): ConnectionHealth {
  switch (status) {
    case AppConnectionStatus.ACTIVE:
      return ConnectionHealth.HEALTHY;
    case AppConnectionStatus.ERROR:
      return ConnectionHealth.NEEDS_RECONNECTING;
    case AppConnectionStatus.MISSING:
      return ConnectionHealth.MISSING;
  }
}

export const workerHealthUtils = { ofGroup };

function statusLabel(status: LabelledChatStatus): string {
  switch (status) {
    case ChatStatus.WORKING:
      return t('Working');
    case ChatStatus.NEEDS_YOU:
      return t('Needs you');
    case ChatStatus.DONE:
      return t('Done');
    case ChatStatus.FAILED:
      return t('Failed');
    case ChatStatus.STOPPED:
      return t('Stopped');
    case ChatStatus.UNREAD:
      return t('New response');
  }
}

export const chatStatusUtils = { statusLabel };

export const connectionHealthUtils = { ofConnection };

export enum ConnectionHealth {
  HEALTHY = 'CONNECTION_HEALTHY',
  NEEDS_RECONNECTING = 'CONNECTION_NEEDS_RECONNECTING',
  MISSING = 'CONNECTION_MISSING',
}

export enum CreditsSeverity {
  DEFAULT = 'DEFAULT',
  WARNING = 'WARNING',
  ERROR = 'ERROR',
}

export enum StepNodeBadgeStatus {
  INVALID = 'INVALID',
  TESTING = 'TESTING',
  FAILED = 'FAILED',
  NEEDS_TEST = 'NEEDS_TEST',
  UNTESTED = 'UNTESTED',
  TESTED = 'TESTED',
  SKIPPED = 'SKIPPED',
}

export enum MemberStatus {
  INVITED = 'INVITED',
}

export enum DataFetchStatus {
  LOAD_FAILED = 'LOAD_FAILED',
}

export enum SaveBarStatus {
  LOCKED = 'LOCKED',
  UNSAVED = 'UNSAVED',
  SAVING = 'SAVING',
  FAILED = 'FAILED',
}

export enum HandlerFlowStatus {
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
}

export enum TestEventStatus {
  SUCCEEDED = 'SUCCEEDED',
  FAILED = 'FAILED',
}

export enum HealthCheckStatus {
  LOADING = 'LOADING',
  PASSED = 'PASSED',
  FAILED = 'FAILED',
  NOT_APPLICABLE = 'NOT_APPLICABLE',
}

export enum WorkerHealth {
  ONLINE = 'ONLINE',
  OFFLINE = 'OFFLINE',
  EMPTY = 'EMPTY',
  STUCK = 'STUCK',
}

export enum SecretManagerStatus {
  NOT_CONFIGURED = 'NOT_CONFIGURED',
  CONNECTED = 'CONNECTED',
  DISCONNECTED = 'DISCONNECTED',
}

export enum SignInMethodStatus {
  CONNECTED = 'CONNECTED',
  NOT_SET_UP = 'NOT_SET_UP',
}

export enum DomainVerificationStatus {
  VERIFIED = 'VERIFIED',
  VERIFYING = 'VERIFYING',
}

export enum BatchChildStatus {
  PENDING = 'PENDING',
  FAILED_TO_START = 'FAILED_TO_START',
  STILL_RUNNING = 'STILL_RUNNING',
  NEVER_STARTED = 'NEVER_STARTED',
  DID_NOT_RUN = 'DID_NOT_RUN',
  LOGS_UNAVAILABLE = 'LOGS_UNAVAILABLE',
}

export type LabelledChatStatus = Exclude<ChatStatus, ChatStatus.INTERRUPTED>;

export enum ChatStatus {
  WORKING = 'WORKING',
  NEEDS_YOU = 'NEEDS_YOU',
  DONE = 'DONE',
  FAILED = 'FAILED',
  INTERRUPTED = 'INTERRUPTED',
  STOPPED = 'CHAT_STOPPED',
  UNREAD = 'UNREAD',
}
