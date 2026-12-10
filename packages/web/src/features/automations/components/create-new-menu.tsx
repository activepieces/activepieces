import { t } from 'i18next';
import {
  ChevronDown,
  LayoutTemplate,
  Loader2,
  MessageSquare,
  Plus,
  Upload,
} from 'lucide-react';
import { ReactNode, useState } from 'react';

import { useEmbedding } from '@/components/providers/embed-provider';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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
import { AutomationsKind } from '../lib/types';

export const CreateNewMenu = ({
  kind,
  canWrite,
  isCreating,
  onCreate,
  onImport,
  onSelectTemplate,
}: {
  kind: AutomationsKind;
  canWrite: boolean;
  isCreating: boolean;
  onCreate: () => void;
  onImport: () => void;
  onSelectTemplate: () => void;
}) => {
  const { embedState } = useEmbedding();
  const [isOpen, setIsOpen] = useState(false);
  const chat = useAgentChatStarters();
  const showImport =
    kind === 'table' ||
    (kind === 'flow' && !embedState.hideExportAndImportFlow);
  const label = createLabel(kind);

  if (!canWrite) {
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
        <TooltipContent>
          {deniedLabel(kind)}
        </TooltipContent>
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
      <DropdownMenuContent align="end" className="w-52">
        <MenuItem
          disabled={isCreating}
          loading={isCreating}
          icon={<Plus />}
          label={t('From scratch')}
          onSelect={onCreate}
        />
        {kind === 'flow' && (
          <MenuItem
            disabled={isCreating}
            icon={<LayoutTemplate />}
            label={t('From template')}
            onSelect={onSelectTemplate}
            closeOnSelect
          />
        )}
        {kind === 'agent' && chat.starters.length > 0 && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger disabled={isCreating}>
              <MessageSquare />
              {t('Build with Chat')}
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
        {showImport && (
          <MenuItem
            disabled={isCreating}
            icon={<Upload />}
            label={kind === 'flow' ? t('Import flow') : t('Import table')}
            onSelect={onImport}
            closeOnSelect
          />
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export function createLabel(kind: AutomationsKind): string {
  switch (kind) {
    case 'flow':
      return t('Create flow');
    case 'table':
      return t('Create table');
    case 'agent':
      return t('Create agent');
  }
}

export function deniedLabel(kind: AutomationsKind): string {
  switch (kind) {
    case 'flow':
      return t('Only project editors can create flows');
    case 'table':
      return t('Only project editors can create tables');
    case 'agent':
      return t('Only project editors can create agents');
  }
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
