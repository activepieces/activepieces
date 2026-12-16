import { AgentToolChoices } from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronDown, Wrench } from 'lucide-react';

import { Button } from '@/components/ui/button';

import { ToolSourcesMenu } from './tool-sources-menu';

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
  return (
    <ToolSourcesMenu
      projectId={projectId}
      value={value}
      onChange={onChange}
      disabled={disabled}
      trigger={
        <Button
          type="button"
          variant="outline"
          className="justify-between"
          data-testid="tool-sources-trigger"
        >
          <span className="flex items-center gap-2">
            <Wrench className="size-4" />
            {value ? t('Custom sources') : t('Platform defaults')}
          </span>
          <ChevronDown className="size-4" />
        </Button>
      }
    />
  );
}
