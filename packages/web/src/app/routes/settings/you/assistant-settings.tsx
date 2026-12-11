import { t } from 'i18next';
import { useState } from 'react';

import { InstructionsEditor } from '@/app/components/settings-hub/sections/memory/general-section';
import { ImportMemoryDialog } from '@/app/components/settings-hub/sections/memory/import-memory-dialog';
import { ManageMemoriesDialog } from '@/app/components/settings-hub/sections/memory/manage-memories-dialog';
import { useChatMemory } from '@/app/components/settings-hub/sections/memory/use-chat-memory';
import {
  AccountRow,
  AccountRows,
} from '@/app/routes/account-settings/account-row';
import { Button } from '@/components/ui/button';

export function AssistantSettings() {
  const { data } = useChatMemory();
  const [manageOpen, setManageOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  return (
    <AccountRows>
      <div
        data-setting-id="assistant.instructions"
        className="flex flex-col gap-3 py-4"
      >
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-medium text-gray-12">
            {t('Personal instructions')}
          </span>
          <span className="text-sm text-gray-11">
            {t('The Assistant keeps these in mind in every chat.')}
          </span>
        </div>
        <InstructionsEditor
          key={data ? 'ready' : 'loading'}
          initial={data?.instructions ?? null}
        />
      </div>
      <AccountRow
        settingId="assistant.memory"
        label={t('Memory')}
        description={t('memoryCount', { count: data?.memories.length ?? 0 })}
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setManageOpen(true)}
          >
            {t('Manage')}
          </Button>
        }
      />
      <AccountRow
        settingId="assistant.import"
        label={t('Import memory from another AI')}
        description={t(
          'Bring your context and facts from another AI assistant. We give you a prompt to fetch them.',
        )}
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setImportOpen(true)}
          >
            {t('Start import')}
          </Button>
        }
      />
      <ManageMemoriesDialog open={manageOpen} onOpenChange={setManageOpen} />
      <ImportMemoryDialog open={importOpen} onOpenChange={setImportOpen} />
    </AccountRows>
  );
}
