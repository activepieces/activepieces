import { ProjectType } from '@activepieces/shared';
import { t } from 'i18next';
import { Folder } from 'lucide-react';
import { KeyboardEvent, useMemo, useState } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { chatDom } from '@/features/chat/lib/chat-dom';
import { getProjectName, projectCollectionUtils } from '@/features/projects';
import { userHooks } from '@/hooks/user-hooks';

import { ProjectPickerData } from '../lib/message-parsers';

import { AnsweredCard } from './chat-ui/answered-card';
import { AskCard } from './chat-ui/ask-card';
import { CardFooter } from './chat-ui/card-footer';
import { ChoiceCustomRow, ChoiceRow } from './chat-ui/choice-row';
import {
  matchesQuery,
  PICKER_SEARCH_MIN,
  PickerNoMatch,
  PickerSearch,
} from './chat-ui/picker-parts';
import { StatusCardHeader, StatusCardTile } from './chat-ui/status-card';
import { useRovingFocus } from './chat-ui/use-roving-focus';

export function ProjectPickerCard({
  picker,
  onResolve,
  onDismiss,
  isInteractive = true,
  selectedProjectId,
  selectedProjectName,
}: ProjectPickerCardProps) {
  const { data: allProjects } = projectCollectionUtils.useAll();
  const { data: currentUser } = userHooks.useCurrentUser();
  const suggestedProjects = picker.suggestedProjects ?? [];
  const title = picker.question?.trim() || t('Which project?');

  const projects = useMemo(() => {
    const visible = (allProjects ?? []).filter(
      (p) =>
        !currentUser ||
        p.type !== ProjectType.PERSONAL ||
        p.ownerId === currentUser.id,
    );
    const hints = picker.suggestedProjects ?? [];
    const rank = (id: string) => {
      const index = hints.findIndex((s) => s.id === id);
      return index === -1 ? hints.length : index;
    };
    return visible
      .map((project) => ({ project, name: getProjectName(project) }))
      .sort((a, b) => rank(a.project.id) - rank(b.project.id));
  }, [allProjects, currentUser, picker.suggestedProjects]);

  const [pickedId, setPickedId] = useState<string | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);

  const chosen =
    projects.find(({ project }) => project.id === pickedId) ??
    (pickedId === null ? projects[0] : undefined);
  const matching = projects.filter(({ name }) =>
    matchesQuery({ query: search, texts: [name] }),
  );
  const rows =
    chosen && !customOpen && !matching.includes(chosen)
      ? [chosen, ...matching]
      : matching;
  const customIndex = rows.length;
  const roving = useRovingFocus({
    count: rows.length + 1,
    current: customOpen
      ? customIndex
      : rows.findIndex(({ project }) => project.id === chosen?.project.id),
    onMove: (index) => (index === customIndex ? openCustom() : pick(index)),
  });

  function pick(index: number) {
    setCustomOpen(false);
    setPickedId(rows[index].project.id);
  }

  function openCustom() {
    setCustomOpen(true);
  }

  const canSubmit = customOpen ? typed.trim() !== '' : chosen !== undefined;

  function submit() {
    if (customOpen) {
      const name = typed.trim();
      if (!name) return;
      setAnswer(name);
      onResolve({ projectName: name });
      return;
    }
    resolveWith(chosen);
  }

  function resolveWith(entry: (typeof projects)[number] | undefined) {
    if (!entry) return;
    setAnswer(entry.name);
    onResolve({ projectId: entry.project.id, projectName: entry.name });
  }

  function onRowKeyDown(index: number, e: KeyboardEvent<HTMLElement>) {
    if (roving.onArrowKey(index, e)) return;
    if (e.key === ' ') {
      e.preventDefault();
      if (index === customIndex) openCustom();
      else pick(index);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (index !== customIndex) resolveWith(rows[index]);
      else if (!customOpen) openCustom();
      else submit();
    }
  }

  if (answer !== null || !isInteractive) {
    const fromHistory = selectedProjectId
      ? projects.find(({ project }) => project.id === selectedProjectId)
          ?.name ??
        suggestedProjects.find((p) => p.id === selectedProjectId)?.name
      : undefined;
    return (
      <AnsweredCard
        pairs={[
          {
            question: title,
            answer:
              answer ??
              fromHistory ??
              selectedProjectName ??
              t('Project selected'),
          },
        ]}
      />
    );
  }

  return (
    <AskCard>
      <StatusCardHeader
        tile={<StatusCardTile kind="bits" icon={Folder} />}
        title={
          <TextWithTooltip tooltipMessage={title}>
            <div className="line-clamp-2 whitespace-normal">{title}</div>
          </TextWithTooltip>
        }
        meta={
          allProjects
            ? t('{count, plural, =1 {1 project} other {# projects}}', {
                count: projects.length,
              })
            : undefined
        }
      />
      {projects.length >= PICKER_SEARCH_MIN && (
        <PickerSearch
          value={search}
          placeholder={t('Search projects')}
          onChange={setSearch}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              roving.focus();
            } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (search.trim()) resolveWith(matching[0]);
              else submit();
            }
          }}
        />
      )}
      <div role="radiogroup" aria-label={title} className="flex flex-col gap-2">
        {rows.length > 0 && (
          <div className="-mx-1 flex max-h-79 flex-col gap-1 overflow-y-auto px-1">
            {rows.map(({ project, name }, index) => (
              <ChoiceRow
                key={project.id}
                ref={roving.register(index)}
                kind="radio"
                selected={!customOpen && project.id === chosen?.project.id}
                label={name}
                tabIndex={roving.tabIndexFor(index)}
                onSelect={() => pick(index)}
                onKeyDown={(e) => onRowKeyDown(index, e)}
              />
            ))}
          </div>
        )}
        {matching.length === 0 && search.trim() !== '' && (
          <PickerNoMatch text={t('No matches')} onClear={() => setSearch('')} />
        )}
        <ChoiceCustomRow
          open={customOpen}
          value={typed}
          leadingSlot={false}
          tabIndex={roving.tabIndexFor(customIndex)}
          itemRef={roving.register(customIndex)}
          onOpen={openCustom}
          onChange={setTyped}
          onKeyDown={(e) => onRowKeyDown(customIndex, e)}
          onFieldKeyDown={(e) => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              roving.step(customIndex, e.key === 'ArrowDown' ? 1 : -1);
            } else if (e.key === 'Escape') {
              chatDom.claimEscape(e.nativeEvent);
              setCustomOpen(false);
              roving.focus(0);
            } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
      </div>
      <CardFooter
        leading={
          onDismiss ? { label: t('Skip'), onClick: onDismiss } : undefined
        }
        primary={{
          label: t('Use this project'),
          disabled: !canSubmit,
          onClick: submit,
        }}
      />
    </AskCard>
  );
}

type ProjectPickerCardProps = {
  picker: ProjectPickerData;
  onResolve: (payload: Record<string, unknown>) => void;
  onDismiss?: () => void;
  isInteractive?: boolean;
  selectedProjectId?: string | null;
  selectedProjectName?: string | null;
};
