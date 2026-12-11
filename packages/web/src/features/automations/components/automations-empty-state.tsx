import { Template, TemplateType } from '@activepieces/shared';
import { t } from 'i18next';
import {
  Bot,
  ChevronRight,
  LayoutTemplate,
  Plus,
  Upload,
} from 'lucide-react';
import { ReactNode, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useEmbedding } from '@/components/providers/embed-provider';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { PieceIconList } from '@/features/pieces/components/piece-icon-list';
import { UseTemplateDialog } from '@/features/templates/components/use-template-dialog';
import { templatesHooks } from '@/features/templates/hooks/templates-hook';
import { platformHooks } from '@/hooks/platform-hooks';
import { cn } from '@/lib/utils';

import { useAgentChatStarters } from '../hooks/use-agent-chat-starters';
import { AutomationsPageKind } from '../lib/types';

import { deniedLabel } from './create-new-menu';

export const AutomationsEmptyState = ({
  kind,
  canWrite,
  canWriteAgent = false,
  isCreating,
  onCreate,
  onCreateAgent,
  onImport,
  onBrowseTemplates,
}: {
  kind: AutomationsPageKind;
  canWrite: boolean;
  canWriteAgent?: boolean;
  isCreating: boolean;
  onCreate: () => void;
  onCreateAgent?: () => void;
  onImport: () => void;
  onBrowseTemplates: () => void;
}) => {
  const { embedState } = useEmbedding();
  const chat = useAgentChatStarters();
  const isFlowPage = kind === 'automations';
  const showImport = !isFlowPage || !embedState.hideExportAndImportFlow;
  const deniedReason = deniedLabel(kind);
  const withAgents = isFlowPage && canWriteAgent && onCreateAgent !== undefined;
  const copy = emptyCopy({ kind, withAgents });

  const options: OptionCardProps[] = [
    {
      icon: <Plus />,
      title: t('Start from scratch'),
      description: copy.scratch,
      onClick: onCreate,
      busy: isCreating,
    },
    ...(isFlowPage
      ? [
          {
            icon: <LayoutTemplate />,
            title: t('Use a template'),
            description: t('Start from a ready-made flow.'),
            onClick: onBrowseTemplates,
          },
        ]
      : []),
    ...(showImport
      ? [
          {
            icon: <Upload />,
            title: isFlowPage ? t('Import a flow') : t('Import a table'),
            description: isFlowPage
              ? t('Upload a flow exported as JSON.')
              : t('Upload a table exported as JSON.'),
            onClick: onImport,
          },
        ]
      : []),
  ];
  const agentOption: OptionCardProps | null =
    withAgents && onCreateAgent
      ? {
          icon: <Bot />,
          title: t('Create an agent'),
          description: t('Write its instructions and pick its tools.'),
          onClick: onCreateAgent,
          busy: isCreating,
        }
      : null;

  return (
    <div
      className="@container flex flex-col gap-8 border-t border-gray-6 px-4 py-8"
      data-testid="automations-empty-state"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-gray-12">{copy.title}</h2>
        <p className="text-sm text-gray-11">{copy.line}</p>
      </div>
      <div
        className={cn(
          'grid grid-cols-1 gap-4',
          agentOption
            ? '@2xl:grid-cols-2 @5xl:grid-cols-4'
            : '@2xl:grid-cols-3',
        )}
      >
        {options.map((option) => (
          <OptionCard
            key={option.title}
            {...option}
            deniedReason={canWrite ? undefined : deniedReason}
          />
        ))}
        {agentOption && <OptionCard {...agentOption} />}
      </div>
      {isFlowPage && chat.starters.length > 0 && canWriteAgent && (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-gray-12">
            {t('Or ask the Assistant to build an agent')}
          </h2>
          <div className="flex flex-wrap gap-2">
            {chat.starters.map((starter) => (
              <Button
                key={starter}
                variant="outline"
                size="sm"
                onClick={() => chat.askChat(starter)}
              >
                {starter}
              </Button>
            ))}
          </div>
        </section>
      )}
      {isFlowPage && (
        <SuggestedTemplates onBrowseTemplates={onBrowseTemplates} />
      )}
    </div>
  );
};

function emptyCopy({
  kind,
  withAgents,
}: {
  kind: AutomationsPageKind;
  withAgents: boolean;
}) {
  if (kind === 'table') {
    return {
      title: t('No tables yet'),
      line: t('Tables store data your flows can read and write.'),
      scratch: t('Add columns and rows yourself.'),
    };
  }
  return {
    title: t('No automations yet'),
    line: withAgents
      ? t(
          'A flow runs steps across your apps when its trigger fires. An agent follows instructions you write.',
        )
      : t('A flow runs steps across your apps when its trigger fires.'),
    scratch: t('Pick a trigger, then add steps.'),
  };
}

function OptionCard({
  icon,
  title,
  description,
  onClick,
  busy = false,
  deniedReason,
}: OptionCardProps & { deniedReason?: string }) {
  const disabled = deniedReason !== undefined;
  const card = (
    <button
      type="button"
      aria-disabled={disabled || busy}
      aria-busy={busy}
      onClick={() => !disabled && !busy && onClick()}
      className={cn(
        'flex w-full items-start gap-3 rounded-xl border border-gray-6 p-4 text-left outline-none transition-colors duration-(--dur-micro) ease-(--ease-ap-out) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9',
        disabled ? 'cursor-not-allowed opacity-50' : 'hover:bg-gray-2',
      )}
    >
      <span className="mt-0.5 shrink-0 text-gray-11 [&_svg]:size-5">
        {icon}
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        <span className="text-sm font-medium text-gray-12">{title}</span>
        <span className="text-sm text-gray-11">{description}</span>
      </span>
    </button>
  );
  if (!disabled) return card;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{card}</TooltipTrigger>
      <TooltipContent>{deniedReason}</TooltipContent>
    </Tooltip>
  );
}

function SuggestedTemplates({
  onBrowseTemplates,
}: {
  onBrowseTemplates: () => void;
}) {
  const navigate = useNavigate();
  const { embedState } = useEmbedding();
  const { platform } = platformHooks.useCurrentPlatform();
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(
    null,
  );
  const { templates, isLoading } = templatesHooks.useTemplates(
    platform.plan.manageTemplatesEnabled
      ? TemplateType.CUSTOM
      : TemplateType.OFFICIAL,
  );
  const topTemplates = templates?.slice(0, 3) ?? [];

  if (!isLoading && topTemplates.length === 0) {
    return null;
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-base font-semibold text-gray-12">
          {t('Templates for you')}
        </h2>
        <button
          type="button"
          onClick={onBrowseTemplates}
          className="flex items-center gap-1 rounded-sm text-sm font-medium text-gray-11 hover:text-gray-12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9"
        >
          {t('All templates')}
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-1 gap-4 @3xl:grid-cols-3">
        {isLoading
          ? Array.from({ length: 3 }).map((_, index) => (
              <div
                key={index}
                className="flex h-36 flex-col gap-2 rounded-xl border border-gray-6 p-4"
              >
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-full" />
              </div>
            ))
          : topTemplates.map((template) => (
              <button
                key={template.id}
                type="button"
                onClick={() =>
                  embedState.isEmbedded
                    ? setSelectedTemplate(template)
                    : navigate(`/templates/${template.id}`)
                }
                className="flex h-36 flex-col gap-1 rounded-xl border border-gray-6 p-4 text-left outline-none transition-colors duration-(--dur-micro) ease-(--ease-ap-out) hover:bg-gray-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9"
              >
                <span className="line-clamp-2 text-sm font-medium text-gray-12">
                  {template.name}
                </span>
                <span className="line-clamp-2 text-sm text-gray-11">
                  {template.summary}
                </span>
                {template.flows?.[0]?.trigger && (
                  <PieceIconList
                    trigger={template.flows[0].trigger}
                    maxNumberOfIconsToShow={4}
                    size="sm"
                    className="mt-auto flex gap-1"
                    excludeCore
                  />
                )}
              </button>
            ))}
      </div>
      {selectedTemplate && (
        <UseTemplateDialog
          key={selectedTemplate.id}
          template={selectedTemplate}
          open={true}
          onOpenChange={(isOpen) => {
            if (!isOpen) setSelectedTemplate(null);
          }}
        />
      )}
    </section>
  );
}

type OptionCardProps = {
  icon: ReactNode;
  title: string;
  description: string;
  onClick: () => void;
  busy?: boolean;
};
