import { AgentToolChoices } from '@activepieces/shared';
import { t } from 'i18next';

import { FormItem, FormLabel } from '@/components/ui/form';
import { ToolSourcesButton } from '@/features/agents';
import { projectCollectionUtils } from '@/features/projects';

export function AgentToolChoicesField({
  value,
  onChange,
  disabled,
}: {
  value: AgentToolChoices | null | undefined;
  onChange: (next: AgentToolChoices | null) => void;
  disabled?: boolean;
}) {
  const { project } = projectCollectionUtils.useCurrentProject();
  return (
    <FormItem>
      <FormLabel>{t('Tool sources')}</FormLabel>
      <ToolSourcesButton
        projectId={project.id}
        value={value}
        onChange={onChange}
        disabled={disabled}
      />
    </FormItem>
  );
}
