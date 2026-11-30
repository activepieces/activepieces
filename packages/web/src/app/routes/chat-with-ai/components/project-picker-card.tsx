import { ProjectType } from '@activepieces/shared';
import { t } from 'i18next';
import { useEffect, useMemo, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { chatDom } from '@/features/chat/lib/chat-dom';
import { getProjectName, projectCollectionUtils } from '@/features/projects';
import { userHooks } from '@/hooks/user-hooks';
import { cn } from '@/lib/utils';

import { ProjectPickerData } from '../lib/message-parsers';

import { AnsweredQuestionsCard } from './chat-card-primitives';
import { AskCard } from './chat-ui/ask-card';
import { ChoiceCustomRow, ChoiceRow } from './chat-ui/choice-row';
import { PickerLink, PickerSearch } from './chat-ui/picker-parts';
import { StatusCardHeader } from './chat-ui/status-card';
import { useChoiceNavigation } from './chat-ui/use-choice-navigation';

const SEARCH_THRESHOLD = 5;
const COLLAPSED_COUNT = 3;
const CUSTOM_ID = '__custom__';

export function ProjectPickerCard({
  picker,
  onResolve,
  isInteractive = true,
  selectedProjectId,
  selectedProjectName,
}: ProjectPickerCardProps) {
  const { data: allProjects } = projectCollectionUtils.useAll();
  const { data: currentUser } = userHooks.useCurrentUser();
  const projects = useMemo(() => {
    const all = allProjects ?? [];
    if (!currentUser) return all;
    return all.filter(
      (p) => p.type !== ProjectType.PERSONAL || p.ownerId === currentUser.id,
    );
  }, [allProjects, currentUser]);

  const [selected, setSelected] = useState<string | null>(null);
  const [typedAnswer, setTypedAnswer] = useState<string | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [search, setSearch] = useState('');
  const [answer, setAnswer] = useState('');
  const focusedField = useRef<HTMLElement | null>(null);
  const restoreRowFocus = useRef(false);

  const suggestedProjects = picker.suggestedProjects ?? [];
  const title = picker.question ?? t('Which project should I work in?');

  const ordered = useMemo(() => {
    const hints = picker.suggestedProjects ?? [];
    const hintIds = new Set(hints.map((s) => s.id));
    const suggested = hints
      .map((s) => projects.find((p) => p.id === s.id))
      .filter((p): p is ProjectItem => p !== undefined);
    return [...suggested, ...projects.filter((p) => !hintIds.has(p.id))];
  }, [picker.suggestedProjects, projects]);

  const named = useMemo(
    () =>
      ordered.map((project) => ({ project, name: getProjectName(project) })),
    [ordered],
  );

  const query = search.trim().toLowerCase();
  const searchable = projects.length > SEARCH_THRESHOLD;
  const collapsible = query === '';
  const matches = collapsible
    ? named
    : named.filter(({ name }) => name.toLowerCase().includes(query));
  const chosenId = customOpen
    ? null
    : pickedId && named.some(({ project }) => project.id === pickedId)
    ? pickedId
    : named[0]?.project.id ?? null;
  const effectiveId = matches.some(({ project }) => project.id === chosenId)
    ? chosenId
    : null;

  const selectedBeyondHead =
    collapsible &&
    !expanded &&
    effectiveId !== null &&
    matches.findIndex(({ project }) => project.id === effectiveId) >=
      COLLAPSED_COUNT;
  const pinnedRow = selectedBeyondHead
    ? matches.find(({ project }) => project.id === effectiveId)
    : undefined;
  const headRows = collapsible ? matches.slice(0, COLLAPSED_COUNT) : matches;
  const headWithPinned = pinnedRow ? [...headRows, pinnedRow] : headRows;
  const tailRows = collapsible
    ? matches
        .slice(COLLAPSED_COUNT)
        .filter(({ project }) => project.id !== pinnedRow?.project.id)
    : [];
  const shownRows = expanded ? [...headRows, ...tailRows] : headWithPinned;
  const customIndex = shownRows.length;
  const navigationIds = [
    ...shownRows.map(({ project }) => project.id),
    CUSTOM_ID,
  ];

  function handleSubmit() {
    if (customOpen) {
      const value = answer.trim();
      if (!value) return;
      setTypedAnswer(value);
      onResolve({ projectName: value });
      return;
    }
    const row = named.find(({ project }) => project.id === effectiveId);
    if (!row) return;
    setSelected(row.project.id);
    onResolve({ projectId: row.project.id, projectName: row.name });
  }

  function activate(index: number) {
    if (index === customIndex) {
      setCustomOpen(true);
      return;
    }
    setCustomOpen(false);
    setPickedId(shownRows[index].project.id);
  }

  const navigation = useChoiceNavigation({
    ids: navigationIds,
    selectedIndex: customOpen
      ? customIndex
      : shownRows.findIndex(({ project }) => project.id === effectiveId),
    isDisabled: () => false,
    onActivate: activate,
    onSubmit: (index) => {
      if (index === customIndex) {
        activate(index);
        return;
      }
      handleSubmit();
    },
  });

  useEffect(() => {
    if (!restoreRowFocus.current || customOpen) return;
    restoreRowFocus.current = false;
    navigation.focusCurrentOrFirst();
  });

  if (selected || typedAnswer || !isInteractive) {
    const projectId = selected ?? selectedProjectId ?? null;
    const resolvedProject = projectId
      ? projects.find((p) => p.id === projectId) ?? null
      : null;
    const displayName = resolveDisplayName({
      resolvedProject,
      projectId,
      typedAnswer,
      selectedProjectName,
      suggestedProjects,
    });
    return (
      <AnsweredQuestionsCard
        pairs={[
          { question: title, answer: displayName || t('Project selected') },
        ]}
      />
    );
  }

  const renderRow = (
    { project, name }: { project: ProjectItem; name: string },
    index: number,
  ) => (
    <ChoiceRow
      key={project.id}
      ref={navigation.register(project.id)}
      kind="radio"
      selected={project.id === effectiveId}
      label={name}
      tabIndex={navigation.tabIndexFor(index)}
      onSelect={() => activate(index)}
      onKeyDown={(e) => navigation.onKeyDown(index, e)}
    />
  );

  return (
    <AskCard>
      <StatusCardHeader
        title={title}
        meta={
          allProjects
            ? t('{count, plural, =1 {1 project} other {# projects}}', {
                count: projects.length,
              })
            : undefined
        }
      />

      {searchable && (
        <PickerSearch
          value={search}
          placeholder={t('Search projects')}
          onChange={setSearch}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              navigation.focusCurrent();
            } else if (e.key === 'Enter') {
              e.preventDefault();
              handleSubmit();
            }
          }}
        />
      )}

      <div role="radiogroup" aria-label={title} className="flex flex-col gap-1">
        <div
          className={cn(
            'flex max-h-80 flex-col gap-1 overflow-y-auto [&>*]:shrink-0',
            searchable && 'min-h-35',
          )}
        >
          {matches.length === 0 ? (
            <div className="flex min-h-24 flex-1 items-center justify-center text-sm text-gray-11">
              {t('No projects match "{query}"', { query: search.trim() })}
            </div>
          ) : (
            <>
              {headWithPinned.map((row, index) => renderRow(row, index))}
              <Collapsible open={expanded} className="contents">
                <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden motion-reduce:data-[state=closed]:animate-none motion-reduce:data-[state=open]:animate-none">
                  <div className="flex flex-col gap-1">
                    {tailRows.map((row, index) =>
                      renderRow(row, headWithPinned.length + index),
                    )}
                  </div>
                </CollapsibleContent>
              </Collapsible>
            </>
          )}
        </div>
        <ChoiceCustomRow
          itemRef={(el) => {
            navigation.register(CUSTOM_ID)(el);
            if (el && customOpen && el !== focusedField.current) {
              focusedField.current = el;
              el.focus({ preventScroll: true });
            }
          }}
          open={customOpen}
          value={answer}
          tabIndex={navigation.tabIndexFor(customIndex)}
          onOpen={() => activate(customIndex)}
          onChange={setAnswer}
          onKeyDown={(e) => navigation.onKeyDown(customIndex, e)}
          onFieldKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              navigation.onKeyDown(customIndex, e);
            } else if (e.key === 'Escape') {
              chatDom.claimEscape(e.nativeEvent);
              restoreRowFocus.current = true;
              setCustomOpen(false);
            } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              handleSubmit();
            }
          }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        {collapsible && tailRows.length > 0 && (
          <PickerLink
            aria-expanded={expanded}
            onClick={() => setExpanded((open) => !open)}
          >
            {expanded
              ? t('Show less')
              : t('Show all {count}', { count: projects.length })}
          </PickerLink>
        )}
        <Button
          size="sm"
          className="ms-auto px-3.5 font-medium"
          disabled={customOpen ? !answer.trim() : !effectiveId}
          onClick={handleSubmit}
        >
          {t('Use this project')}
        </Button>
      </div>
    </AskCard>
  );
}

function resolveDisplayName({
  resolvedProject,
  projectId,
  typedAnswer,
  selectedProjectName,
  suggestedProjects,
}: {
  resolvedProject: ProjectItem | null;
  projectId: string | null;
  typedAnswer: string | null;
  selectedProjectName?: string | null;
  suggestedProjects: Array<{ id: string; name: string }>;
}): string {
  if (resolvedProject) return getProjectName(resolvedProject);
  if (typedAnswer) return typedAnswer;
  if (selectedProjectName) return selectedProjectName;
  if (projectId) {
    return suggestedProjects.find((p) => p.id === projectId)?.name ?? '';
  }
  return suggestedProjects[0]?.name ?? '';
}

type ProjectItem = NonNullable<
  ReturnType<typeof projectCollectionUtils.useAll>['data']
>[number];

type ProjectPickerCardProps = {
  picker: ProjectPickerData;
  onResolve: (payload: Record<string, unknown>) => void;
  isInteractive?: boolean;
  selectedProjectId?: string | null;
  selectedProjectName?: string | null;
};
