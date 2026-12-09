import { ApErrorParams, ErrorCode } from '@activepieces/core-utils';
import { ChatUIResponse } from '@activepieces/shared';
import { t } from 'i18next';
import { BotIcon, CircleX, RotateCcw } from 'lucide-react';
import React from 'react';
import { Trans } from 'react-i18next';

import {
  ChatBubble,
  ChatBubbleAction,
  ChatBubbleAvatar,
  ChatBubbleMessage,
} from '../chat-bubble';

const formatError = (
  projectId: string | undefined | null,
  flowId: string,
  error: ApErrorParams,
) => {
  switch (error.code) {
    case ErrorCode.NO_CHAT_RESPONSE:
      return projectId ? (
        <span>
          <Trans
            i18nKey="No response from the chatbot. Ensure that <b>Respond on UI</b> is in <a>your flow</a>."
            components={{
              b: <strong key="b" />,
              a: (
                <a
                  key="a"
                  href={`/projects/${projectId}/flows/${flowId}`}
                  className="text-accent-11 underline"
                  target="_blank"
                  rel="noreferrer"
                />
              ),
            }}
          />
        </span>
      ) : (
        <span>
          {t(
            'The chatbot is not responding. It seems there might be an issue with how this chat was set up. Please contact the person who shared this chat link with you for assistance.',
          )}
        </span>
      );
    case ErrorCode.ENTITY_NOT_FOUND:
      if (error.params.entityType === 'flow') {
        return (
          <span>
            {t('The chat flow you are trying to access no longer exists.')}
          </span>
        );
      }
      return <span>{t('Something went wrong. Please try again.')}</span>;
    case ErrorCode.VALIDATION:
      return (
        <span>
          {t('Validation error: {msg}', { msg: error.params.message })}
        </span>
      );
    default:
      return <span>{t('Something went wrong. Please try again.')}</span>;
  }
};

interface ErrorBubbleProps {
  chatUI: ChatUIResponse | null | undefined;
  flowId: string;
  sendingError: ApErrorParams;
  sendMessage: (arg0: { isRetrying: boolean }) => void;
}

export const ErrorBubble = ({
  chatUI,
  flowId,
  sendingError,
  sendMessage,
}: ErrorBubbleProps) => (
  <ChatBubble variant="received" className="pb-8">
    <div className="relative">
      <ChatBubbleAvatar
        src={chatUI?.platformLogoUrl}
        fallback={<BotIcon className="size-5" />}
      />
      <div className="absolute -bottom-[2px] -right-[2px]">
        <CircleX className="size-4 text-danger-11" strokeWidth={3} />
      </div>
    </div>
    <ChatBubbleMessage className="text-danger-11">
      {formatError(chatUI?.projectId, flowId, sendingError)}
    </ChatBubbleMessage>
    <div className="flex gap-1">
      <ChatBubbleAction
        variant="outline"
        className="size-5 mt-2"
        icon={<RotateCcw className="size-3" />}
        onClick={() => {
          sendMessage({ isRetrying: true });
        }}
      />
    </div>
  </ChatBubble>
);

ErrorBubble.displayName = 'ErrorBubble';
