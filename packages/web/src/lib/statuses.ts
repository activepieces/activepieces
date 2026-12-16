import {
  PieceUpgradeFlowOutcome,
  PieceUpgradeRunStatus,
  PieceUpgradeRunSummary,
  PieceUpgradeRunType,
} from '@activepieces/shared';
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

function runDisplayStatus(
  run: PieceUpgradeRunSummary,
): PieceUpgradeRunStatus | PieceUpgradeRunDisplayStatus {
  return run.revertedBy ? PieceUpgradeRunDisplayStatus.REVERTED : run.status;
}

function runStatusLabel(
  status: PieceUpgradeRunStatus | PieceUpgradeRunDisplayStatus,
): string {
  switch (status) {
    case PieceUpgradeRunDisplayStatus.REVERTED:
      return t('Reverted');
    case PieceUpgradeRunStatus.RUNNING:
      return t('Running');
    case PieceUpgradeRunStatus.COMPLETED:
      return t('Completed');
    case PieceUpgradeRunStatus.FAILED:
      return t('Failed');
  }
}

function flowOutcomeLabel({
  outcome,
  type,
}: {
  outcome: PieceUpgradeFlowOutcome;
  type: PieceUpgradeRunType;
}): string {
  switch (outcome) {
    case PieceUpgradeFlowOutcome.PENDING:
      return t('Pending');
    case PieceUpgradeFlowOutcome.UPGRADED:
      return type === PieceUpgradeRunType.REVERT
        ? t('Reverted')
        : t('Upgraded');
    case PieceUpgradeFlowOutcome.SKIPPED:
      return t('Skipped');
    case PieceUpgradeFlowOutcome.FAILED:
      return t('Failed');
  }
}

export const pieceUpgradeStatusUtils = {
  runDisplayStatus,
  runStatusLabel,
  flowOutcomeLabel,
};

export enum PieceUpgradeRunDisplayStatus {
  REVERTED = 'REVERTED',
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
