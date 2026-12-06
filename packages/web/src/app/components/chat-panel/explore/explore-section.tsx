import {
  Template,
  TemplateTelemetryEventType,
  TemplateType,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Search,
  SearchX,
  Sparkles,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { chatTeamUtils, useChatTeam } from '@/features/chat/lib/chat-team';
import { templatesHooks, templatesTelemetryApi } from '@/features/templates';
import { cn } from '@/lib/utils';

import { ExploreTemplateTile } from './explore-template-tile';
import { ExploreCategory, exploreUtils } from './explore-utils';
import { useExploreTemplates } from './use-explore-templates';

export function ExploreSection({
  active,
  onShowChat,
  onShowExplore,
  onAskChat,
}: ExploreSectionProps) {
  const navigate = useNavigate();
  const { templates, isLoading, isError, refetch } = useExploreTemplates();
  const { data: preferredOrder } = templatesHooks.useTemplateCategories();
  const [search, setSearch] = useState('');
  const [pickedCategory, setCategory] = useState<string | null>(null);
  const teamCategory = chatTeamUtils.find(
    useChatTeam((state) => state.teamId),
  )?.exploreCategory;
  const category =
    pickedCategory ??
    (teamCategory &&
    templates.some((template) =>
      exploreUtils.inCategory({ template, category: teamCategory }),
    )
      ? teamCategory
      : exploreUtils.ALL);

  const categories = useMemo(
    () =>
      exploreUtils.orderedCategories({
        templates,
        preferredOrder: preferredOrder ?? [],
      }),
    [templates, preferredOrder],
  );

  const shown = useMemo(
    () =>
      exploreUtils.visible({
        templates,
        search,
        category,
      }),
    [templates, search, category],
  );

  const openTemplate = (template: Template) => {
    navigate(`/templates/${template.id}`);
    if (template.type === TemplateType.OFFICIAL) {
      templatesTelemetryApi.sendEvent({
        eventType: TemplateTelemetryEventType.VIEW,
        templateId: template.id,
      });
    }
  };
  const askAbout = (template: Template) =>
    onAskChat(
      t('Help me set up the "{name}" template. {summary}', {
        name: template.name,
        summary: template.summary,
      }),
    );
  const pickCategory = (name: string) => {
    setCategory(name);
    onShowExplore();
  };

  return (
    <div className="flex flex-1 flex-col px-3 md:px-10">
      <div className="flex flex-1 flex-col rounded-t-3xl border border-b-0 bg-panel px-3 md:px-5">
        <div className="flex shrink-0 items-center gap-2 px-2 pt-5 pb-5">
          <SearchPill
            search={search}
            onSearch={setSearch}
            onOpen={onShowExplore}
          />
          <CategoryPill
            categories={categories}
            total={templates.length}
            selected={category}
            onSelect={pickCategory}
          />
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto shrink-0 gap-1"
            onClick={active ? onShowChat : onShowExplore}
          >
            {active ? (
              <>
                <ChevronUp className="size-4" />
                {t('Back to chat')}
              </>
            ) : (
              <>
                {t('Browse all')}
                <ChevronDown className="size-4" />
              </>
            )}
          </Button>
        </div>
        <div className="flex-1 pb-16">
          <ExploreGrid
            templates={shown}
            hasAny={templates.length > 0}
            search={search}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            onReset={() => {
              setSearch('');
              setCategory(exploreUtils.ALL);
            }}
            onOpen={openTemplate}
            onAskChat={askAbout}
            onAskChatAbout={onAskChat}
          />
          {(category !== exploreUtils.ALL || search.trim().length > 0) &&
            shown.length > 0 && (
              <div className="flex justify-center pt-8">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setCategory(exploreUtils.ALL);
                  }}
                >
                  {t('Show all {count} templates', {
                    count: templates.length,
                  })}
                </Button>
              </div>
            )}
        </div>
      </div>
    </div>
  );
}

function SearchPill({
  search,
  onSearch,
  onOpen,
}: {
  search: string;
  onSearch: (value: string) => void;
  onOpen: () => void;
}) {
  const [open, setOpen] = useState(search.length > 0);
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          onOpen();
        }}
        className={cn(PILL, 'text-gray-11 hover:bg-gray-3 hover:text-gray-12')}
      >
        <Search className="size-4" />
        {t('Search')}
      </button>
    );
  }
  return (
    <label className={cn(PILL, 'bg-gray-3 focus-within:border-gray-8')}>
      <Search className="size-4 shrink-0 text-gray-11" />
      <input
        autoFocus
        data-testid="explore-search-input"
        value={search}
        onChange={(event) => onSearch(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          onSearch('');
          setOpen(false);
        }}
        placeholder={t('Search templates')}
        aria-label={t('Search templates')}
        className="w-32 min-w-0 bg-transparent text-sm outline-none placeholder:text-gray-11 sm:w-48"
      />
      <button
        type="button"
        aria-label={t('Clear search')}
        onClick={() => {
          onSearch('');
          setOpen(false);
        }}
        className="rounded-full text-gray-11 hover:text-gray-12"
      >
        <X className="size-3.5" />
      </button>
    </label>
  );
}

function CategoryPill({
  categories,
  total,
  selected,
  onSelect,
}: {
  categories: ExploreCategory[];
  total: number;
  selected: string;
  onSelect: (category: string) => void;
}) {
  const options = [
    { name: exploreUtils.ALL, label: t('All templates'), count: total },
    ...categories,
  ];
  const current =
    options.find((option) => option.name === selected) ?? options[0];
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(PILL, 'font-medium text-gray-12 hover:bg-gray-3')}
        >
          <span className="truncate">{current.label}</span>
          <ChevronDown className="size-3.5 shrink-0 text-gray-11" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-56">
        {options.map((option) => (
          <DropdownMenuItem
            key={option.name}
            onSelect={() => onSelect(option.name)}
            className="gap-2"
          >
            <span className="flex-1 truncate">{option.label}</span>
            <span className="text-xs text-gray-11">{option.count}</span>
            <Check
              className={cn(
                'size-4',
                option.name === selected ? 'opacity-100' : 'opacity-0',
              )}
            />
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ExploreGrid({
  templates,
  hasAny,
  search,
  isLoading,
  isError,
  onRetry,
  onReset,
  onOpen,
  onAskChat,
  onAskChatAbout,
}: ExploreGridProps) {
  if (isLoading) {
    return (
      <div className={GRID}>
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="flex flex-col gap-3 p-2">
            <Skeleton className="aspect-[16/10] rounded-xl" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ))}
      </div>
    );
  }
  if (isError) {
    return <DataFetchErrorState entity={t('templates')} onRetry={onRetry} />;
  }
  if (templates.length === 0) {
    return (
      <NoResults
        search={search}
        onReset={hasAny ? onReset : null}
        onAskChat={onAskChatAbout}
      />
    );
  }
  return (
    <div className={GRID}>
      {templates.map((template) => (
        <ExploreTemplateTile
          key={template.id}
          template={template}
          onOpen={onOpen}
          onAskChat={onAskChat}
        />
      ))}
    </div>
  );
}

function NoResults({
  search,
  onReset,
  onAskChat,
}: {
  search: string;
  onReset: (() => void) | null;
  onAskChat: (text: string) => void;
}) {
  const query = search.trim();
  return (
    <Empty className="min-h-80">
      <EmptyHeader className="max-w-md">
        <EmptyMedia variant="icon">
          <SearchX />
        </EmptyMedia>
        <EmptyTitle>
          {query
            ? t('No templates match "{search}"', { search: query })
            : t('No templates here yet')}
        </EmptyTitle>
        <EmptyDescription>
          {t('Describe what you want to automate and chat builds it for you.')}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="flex-row justify-center gap-2">
        <Button
          className="gap-1.5"
          onClick={() =>
            onAskChat(
              query
                ? t('Build me an automation for: {search}', { search: query })
                : t('What can I automate for my team?'),
            )
          }
        >
          <Sparkles className="size-4" />
          {t('Ask chat to build it')}
        </Button>
        {onReset && (
          <Button variant="outline" onClick={onReset}>
            {t('Show all templates')}
          </Button>
        )}
      </EmptyContent>
    </Empty>
  );
}

const PILL =
  'flex h-8 min-w-0 items-center gap-2 rounded-full border border-gray-6 px-3 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-gray-8/50';
const GRID = 'grid grid-cols-1 gap-x-2 gap-y-4 sm:grid-cols-2 lg:grid-cols-3';

type ExploreSectionProps = {
  active: boolean;
  onShowChat: () => void;
  onShowExplore: () => void;
  onAskChat: (prompt: string) => void;
};

type ExploreGridProps = {
  templates: Template[];
  hasAny: boolean;
  search: string;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => unknown;
  onReset: () => void;
  onOpen: (template: Template) => void;
  onAskChat: (template: Template) => void;
  onAskChatAbout: (text: string) => void;
};
