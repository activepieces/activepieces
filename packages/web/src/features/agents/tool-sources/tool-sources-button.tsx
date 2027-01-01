import { isNil } from '@activepieces/core-utils';
import { AgentToolChoices } from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronsUpDown, Wrench } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import { ToolSourcesMenuItems } from './tool-sources-menu';

export function ToolSourcesButton({
  projectId,
  value,
  onChange,
  disabled,
}: {
  projectId: string | null | undefined;
  value: AgentToolChoices | null | undefined;
  onChange: (next: AgentToolChoices | null) => void;
  disabled?: boolean;
}) {
  const custom = !isNil(value);
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <Button
          type="button"
          variant="outline"
          className="w-full justify-between bg-gray-1 px-3 font-normal"
          data-testid="tool-sources-trigger"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Wrench className="size-4 text-gray-11" />
            <span className="truncate">
              {custom ? t('Custom sources') : t('Platform defaults')}
            </span>
            {custom && (
              <span className="size-1.5 shrink-0 rounded-full bg-accent-10" />
            )}
          </span>
          <ChevronsUpDown className="size-4 text-gray-11" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-(--radix-dropdown-menu-trigger-width) min-w-64"
        data-testid="tool-sources-menu"
      >
        <ToolSourcesMenuItems
          projectId={projectId}
          value={value}
          onChange={onChange}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
