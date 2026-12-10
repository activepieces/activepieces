import { ChatUIResponse } from '@activepieces/shared';
import { t } from 'i18next';

import { LogoPlate } from '@/components/custom/logo-plate';

export function ChatIntro({ chatUI, botName }: ChatIntroProps) {
  return (
    <div className="flex w-full max-w-3xl flex-col items-start gap-4 px-4 py-8">
      {chatUI?.platformLogoUrl && (
        <LogoPlate
          src={chatUI.platformLogoUrl}
          alt={botName}
          size="xl"
          border
          className="rounded-xl"
        />
      )}
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-gray-12 text-balance">
          {t("Hi, I'm {botName}", { botName })}
        </h1>
        <p className="text-base text-gray-11">
          {t('How can I help you today?')}
        </p>
      </div>
    </div>
  );
}

type ChatIntroProps = {
  chatUI: ChatUIResponse | null | undefined;
  botName: string;
};
