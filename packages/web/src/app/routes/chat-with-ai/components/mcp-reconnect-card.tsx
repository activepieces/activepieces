import { t } from 'i18next';
import { Plug } from 'lucide-react';
import { useState } from 'react';

import { LogoPlate } from '@/components/custom/logo-plate';

import { OneRowCard } from './chat-ui/picker-parts';
import { StatusCardTile } from './chat-ui/status-card';

export function McpReconnectCard({
  reconnect,
  onResolve,
  onDismiss,
  isInteractive = true,
}: {
  reconnect: McpReconnectData;
  onResolve?: (payload: Record<string, unknown>) => void;
  onDismiss?: () => void;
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
    <OneRowCard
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
        opened && onResolve
          ? t('Finish signing in, then confirm')
          : t('Sign in again')
      }
      action={
        opened && onResolve
          ? {
              label: t("I've reconnected"),
              quiet: true,
              disabled: continued,
              onClick: () => {
                setContinued(true);
                onResolve({
                  reconnected: true,
                  message: `The user reconnected ${reconnect.displayName}. Retry the action that failed.`,
                });
              },
            }
          : {
              label: t('Reconnect'),
              disabled: !canOpen,
              onClick: () => {
                openReconnectPopup(reconnect.connectUrl);
                setOpened(true);
              },
            }
      }
      onSkip={onDismiss}
    />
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
