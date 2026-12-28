import { FriendlyPieceError, isNil } from '@activepieces/core-utils';
import { t } from 'i18next';
import {
  AlertOctagon,
  AlertTriangle,
  Hourglass,
  KeyRound,
  Search,
  ServerCrash,
  ShieldOff,
  XCircle,
  type LucideIcon,
} from 'lucide-react';

import { CollapsibleJson } from '@/components/custom/collapsible-json';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

import { CopyAiPromptButton } from './copy-ai-prompt';
import { ErrorExplanationContext } from './explanation-prompt';

type FriendlyErrorViewProps = {
  error: FriendlyPieceError;
  explanationContext?: ErrorExplanationContext;
  pieceDisplayName?: string;
  summary?: ErrorSummary;
  className?: string;
  isTrigger?: boolean;
};

const FriendlyErrorView = ({
  error,
  explanationContext,
  pieceDisplayName,
  summary,
  className,
  isTrigger = false,
}: FriendlyErrorViewProps) => {
  const { status } = error;
  const presentation = getStatusPresentation({ status, isTrigger });
  const { Icon, tone } = presentation;
  const { headline, hint } = summary ?? presentation;
  const isHttpError = !isNil(status);
  const messageText = pickDisplayMessage(error);
  const showMessage = !isNil(messageText) && messageText.length > 0;
  const messageLabel = isHttpError
    ? pieceDisplayName
      ? t('Response from {pieceDisplayName}', { pieceDisplayName })
      : t('What the service said')
    : t('Error message');
  const technicalPayload = stripInternalMarker(error);

  return (
    <div
      className={cn(
        'flex flex-col rounded-md border border-gray-6 overflow-hidden',
        className,
      )}
    >
      <div className={cn('flex items-start gap-3 px-4 py-3', tone.headerBg)}>
        <Icon className={cn('size-5 mt-0.5 shrink-0', tone.iconColor)} />
        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={cn('text-sm font-medium', tone.headlineColor)}>
              {headline}
            </span>
            {!isNil(status) && (
              <Badge variant="outline" className={tone.badgeColor}>
                {t('HTTP {status}', { status })}
              </Badge>
            )}
          </div>
          <p className="text-xs text-gray-11 leading-relaxed">{hint}</p>
        </div>
      </div>
      {showMessage && (
        <div className="px-4 py-3 border-t border-gray-6 bg-gray-1 flex flex-col gap-1">
          <span className="text-xs font-medium text-gray-11">
            {messageLabel}
          </span>
          <p className="text-sm text-gray-12 break-words whitespace-pre-wrap">
            {messageText}
          </p>
        </div>
      )}
      {explanationContext && (
        <CopyAiPromptButton error={error} context={explanationContext} />
      )}
      <CollapsibleJson
        json={error.raw ?? technicalPayload}
        label={t('Technical Details')}
        className="border-t border-gray-6 px-4 py-3"
      />
    </div>
  );
};

const stripInternalMarker = (
  error: FriendlyPieceError,
): Record<string, unknown> => {
  const entries = Object.entries(error).filter(
    ([key]) => key !== '__apErrorVersion',
  );
  return Object.fromEntries(entries);
};

const pickDisplayMessage = (error: FriendlyPieceError): string | undefined => {
  const candidates = [error.apiMessage, error.message];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate;
    }
  }
  return undefined;
};

type ErrorSummary = {
  headline: string;
  hint: string;
};

type StatusPresentation = ErrorSummary & {
  Icon: LucideIcon;
  tone: StatusTone;
};

type StatusTone = {
  headerBg: string;
  iconColor: string;
  headlineColor: string;
  badgeColor: string;
};

const DESTRUCTIVE_TONE: StatusTone = {
  headerBg: 'bg-danger-3',
  iconColor: 'text-danger-11',
  headlineColor: 'text-danger-11',
  badgeColor: 'border-danger-7 text-danger-11 bg-danger-3',
};

const WARNING_TONE: StatusTone = {
  headerBg: 'bg-warning-3',
  iconColor: 'text-warning-11',
  headlineColor: 'text-gray-12',
  badgeColor: 'border-warning-7 text-warning-11 bg-warning-3',
};

const getStatusPresentation = ({
  status,
  isTrigger,
}: {
  status: number | undefined;
  isTrigger: boolean;
}): StatusPresentation => {
  if (isNil(status)) {
    return {
      Icon: AlertOctagon,
      headline: isTrigger ? t('Trigger failed') : t('Step failed'),
      hint: isTrigger
        ? t(
            'The trigger did not complete successfully. Check the trigger configuration, or contact support if the issue persists.',
          )
        : t(
            'The step did not complete successfully. Check the step configuration, or contact support if the issue persists.',
          ),
      tone: DESTRUCTIVE_TONE,
    };
  }
  if (status === 401) {
    return {
      Icon: KeyRound,
      headline: t('Authentication failed'),
      hint: t(
        'The connected account could not authenticate with the service. Try reconnecting the account, or check that the credentials have not expired or been revoked.',
      ),
      tone: DESTRUCTIVE_TONE,
    };
  }
  if (status === 403) {
    return {
      Icon: ShieldOff,
      headline: t('Permission denied'),
      hint: t(
        'The connected account does not have permission for this action.',
      ),
      tone: DESTRUCTIVE_TONE,
    };
  }
  if (status === 404) {
    return {
      Icon: Search,
      headline: t('Resource not found'),
      hint: t(
        'The service could not find the requested resource. Double-check the IDs or names in the step input.',
      ),
      tone: WARNING_TONE,
    };
  }
  if (status === 408 || status === 504) {
    return {
      Icon: Hourglass,
      headline: t('Request timed out'),
      hint: t(
        'The service did not respond in time. This is usually a temporary issue — try the step again in a few moments.',
      ),
      tone: WARNING_TONE,
    };
  }
  if (status === 429) {
    return {
      Icon: Hourglass,
      headline: t('Too many requests'),
      hint: t(
        'The service is rate-limiting this account. Wait a few minutes and try again, or reduce how frequently this flow runs.',
      ),
      tone: WARNING_TONE,
    };
  }
  if (status >= 500) {
    return {
      Icon: ServerCrash,
      headline: t('The service is unavailable'),
      hint: t(
        "The service reported an internal error. This isn't an issue with your configuration — try again later, and check the service's status page if it persists.",
      ),
      tone: WARNING_TONE,
    };
  }
  if (status === 400 || status === 422) {
    return {
      Icon: AlertTriangle,
      headline: t('The request was rejected'),
      hint: t(
        'The service rejected the request. Review the step input and verify each field matches what the service expects.',
      ),
      tone: DESTRUCTIVE_TONE,
    };
  }
  if (status >= 400 && status < 500) {
    return {
      Icon: AlertTriangle,
      headline: t('The request was rejected'),
      hint: t(
        'The service rejected the request. Review the step input and the message below for details.',
      ),
      tone: DESTRUCTIVE_TONE,
    };
  }
  return {
    Icon: XCircle,
    headline: isTrigger ? t('Trigger failed') : t('Step failed'),
    hint: isTrigger
      ? t(
          'The trigger did not complete successfully. Check the trigger configuration and the message below.',
        )
      : t(
          'The step did not complete successfully. Check the step configuration and the message below.',
        ),
    tone: DESTRUCTIVE_TONE,
  };
};

FriendlyErrorView.displayName = 'FriendlyErrorView';

export { FriendlyErrorView };
