import { t } from 'i18next';
import {
  ChevronDown,
  Bot,
  LayoutTemplate,
  Loader2,
  Plus,
  Sparkles,
  Upload,
} from 'lucide-react';
import { ReactNode, useState } from 'react';

import { useEmbedding } from '@/components/providers/embed-provider';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

import { useAgentChatStarters } from '../hooks/use-agent-chat-starters';
import { AutomationsPageKind } from '../lib/types';

export const CreateNewMenu = ({
  kind,
  canWrite,
  canWriteAgent,
  showAgents,
  isCreating,
  onCreate,
  onCreateAgent,
  onImport,
  onSelectTemplate,
}: {
  kind: AutomationsPageKind;
  canWrite: boolean;
  canWriteAgent: boolean;
  showAgents: boolean;
  isCreating: boolean;
  onCreate: () => void;
  onCreateAgent: () => void;
  onImport: () => void;
  onSelectTemplate: () => void;
}) => {
  const { embedState } = useEmbedding();
  const [isOpen, setIsOpen] = useState(false);
  const chat = useAgentChatStarters();
  const isTable = kind === 'table';
  const showImport = isTable || !embedState.hideExportAndImportFlow;
  const agentItems = !isTable && showAgents && canWriteAgent;
  const label = createLabel(kind);

  if (!canWrite && !agentItems) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            data-testid="automations-create-button"
            aria-disabled
            className="opacity-50"
            onClick={(e) => e.preventDefault()}
          >
            {label}
            <ChevronDown />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{deniedLabel(kind)}</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <DropdownMenu
      open={isOpen}
      onOpenChange={(next) => {
        if (isCreating && !next) return;
        setIsOpen(next);
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button data-testid="automations-create-button">
          {label}
          <ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {canWrite && (
          <>
            {!isTable && agentItems && (
              <DropdownMenuLabel>{t('Flow')}</DropdownMenuLabel>
            )}
            <MenuItem
              disabled={isCreating}
              loading={isCreating}
              icon={<Plus />}
              label={t('From scratch')}
              onSelect={onCreate}
            />
            {!isTable && (
              <MenuItem
                disabled={isCreating}
                icon={<LayoutTemplate />}
                label={t('From template')}
                onSelect={onSelectTemplate}
                closeOnSelect
              />
            )}
            {showImport && (
              <MenuItem
                disabled={isCreating}
                icon={<Upload />}
                label={isTable ? t('Import table') : t('Import flow')}
                onSelect={onImport}
                closeOnSelect
              />
            )}
          </>
        )}
        {agentItems && (
          <>
            {canWrite && <DropdownMenuSeparator />}
            <DropdownMenuLabel>{t('Agent')}</DropdownMenuLabel>
            <MenuItem
              disabled={isCreating}
              icon={<Bot />}
              label={t('Write instructions')}
              onSelect={onCreateAgent}
            />
            {chat.starters.length > 0 && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger disabled={isCreating}>
                  <Sparkles />
                  {t('Build with Assistant')}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-56">
                  {chat.starters.map((starter) => (
                    <DropdownMenuItem
                      key={starter}
                      onSelect={() => chat.askChat(starter)}
                    >
                      {starter}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export function createLabel(kind: AutomationsPageKind): string {
  return kind === 'table' ? t('Create table') : t('Create');
}

export function deniedLabel(kind: AutomationsPageKind): string {
  return kind === 'table'
    ? t('Only project editors can create tables')
    : t('Only project editors can create flows');
}

function MenuItem({
  disabled,
  loading = false,
  icon,
  label,
  onSelect,
  closeOnSelect = false,
}: {
  disabled: boolean;
  loading?: boolean;
  icon: ReactNode;
  label: string;
  onSelect: () => void;
  closeOnSelect?: boolean;
}) {
  return (
    <DropdownMenuItem
      disabled={disabled}
      onSelect={(event) => {
        if (!closeOnSelect) event.preventDefault();
        onSelect();
      }}
    >
      {loading ? <Loader2 className="animate-spin" /> : icon}
      {loading ? t('Creating…') : label}
    </DropdownMenuItem>
  );
}
