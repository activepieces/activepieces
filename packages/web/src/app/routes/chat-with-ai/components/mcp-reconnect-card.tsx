import { t } from 'i18next';
import { Check, Plug } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';

import { LogoPlate } from '@/components/custom/logo-plate';
import { Button } from '@/components/ui/button';
import { MOTION } from '@/features/workspace/lib/chat-layout';

import { AskCard } from './chat-ui/ask-card';
import { StatusCardHeader, StatusCardTile } from './chat-ui/status-card';

export function McpReconnectCard({
  reconnect,
  onResolve,
  isInteractive = true,
}: {
  reconnect: McpReconnectData;
  onResolve?: (payload: Record<string, unknown>) => void;
  isInteractive?: boolean;
}) {
  const [opened, setOpened] = useState(false);
  const [continued, setContinued] = useState(false);

  const canOpen = reconnect.connectUrl.startsWith('https://');

  if (!isInteractive) {
    return (
      <div className="my-2 flex items-center gap-3 rounded-xl border bg-gray-1 p-3">
        <ConnectorIcon logoUrl={reconnect.logoUrl} />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">{reconnect.displayName}</div>
          <div className="text-xs text-gray-11">{t('Connected')}</div>
        </div>
      </div>
    );
  }

  return (
    <AskCard>
      <StatusCardHeader
        tile={
          <StatusCardTile
            kind="app"
            summary={{
              logoUrl: reconnect.logoUrl,
              displayName: reconnect.displayName,
            }}
          />
        }
        title={t('Reconnect {name}', { name: reconnect.displayName })}
        meta={
          <span className="whitespace-normal">
            {t('The connection needs a new sign-in')}
          </span>
        }
        trailing={
          continued ? (
            <motion.span
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
              className="flex shrink-0 items-center justify-center"
            >
              <Check aria-hidden className="size-5 text-success-11" />
            </motion.span>
          ) : !opened ? (
            <Button
              size="sm"
              className="px-3.5 font-medium"
              disabled={!canOpen}
              onClick={() => {
                openReconnectPopup(reconnect.connectUrl);
                setOpened(true);
              }}
            >
              {t('Reconnect')}
            </Button>
          ) : (
            onResolve && (
              <Button
                size="sm"
                variant="outline"
                className="px-3.5"
                onClick={() => {
                  setContinued(true);
                  onResolve({
                    reconnected: true,
                    message: `The user reconnected ${reconnect.displayName}. Retry the action that failed.`,
                  });
                }}
              >
                {t("I've reconnected")}
              </Button>
            )
          )
        }
      />
    </AskCard>
  );
}

function openReconnectPopup(url: string) {
  const width = 520;
  const height = 640;
  const left = window.screenX + Math.max(0, (window.outerWidth - width) / 2);
  const top = window.screenY + Math.max(0, (window.outerHeight - height) / 2);
  window.open(
    url,
    'ap-mcp-reconnect',
    `popup=yes,width=${width},height=${height},left=${left},top=${top},noopener,noreferrer`,
  );
}

function ConnectorIcon({ logoUrl }: { logoUrl?: string }) {
  if (logoUrl) {
    return (
      <LogoPlate
        src={logoUrl}
        alt=""
        border
        className="size-10 rounded-xl p-1.5"
      />
    );
  }
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border bg-gray-3/40">
      <Plug className="h-5 w-5 text-gray-11" />
    </div>
  );
}

export type McpReconnectData = {
  connectorUuid: string;
  displayName: string;
  connectUrl: string;
  logoUrl?: string;
  reason?: 'expired' | 'unauthorized' | 'revoked';
};
