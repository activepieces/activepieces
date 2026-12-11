import { t } from 'i18next';
import { CornerDownLeft, X } from 'lucide-react';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { useDebounce } from 'use-debounce';

import { useEmbedding } from '@/components/providers/embed-provider';
import {
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
import { useAssistantAvailable } from '@/features/assistant/use-assistant-available';
import { projectCollectionUtils } from '@/features/projects';

import { recordAccess, type AccessedItemType } from './access-history';
import {
  type SearchCommand,
  searchCommandUtils,
  useAskAssistantCommand,
  useSearchCommands,
} from './search-commands';
import { SearchResultRow } from './search-result-item';
import {
  type SearchResultItem,
  useGlobalSearchResults,
} from './use-global-search-results';

type GlobalSearchContextType = {
  open: boolean;
  setOpen: (open: boolean) => void;
};

const GlobalSearchContext = createContext<GlobalSearchContextType | null>(null);

export function useGlobalSearch() {
  const ctx = useContext(GlobalSearchContext);
  if (!ctx) {
    throw new Error('useGlobalSearch must be used within GlobalSearchProvider');
  }
  return ctx;
}

function SkeletonRows() {
  return (
    <>
      {[1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-2 px-2 py-2">
          <div className="size-4 shrink-0 animate-pulse rounded-md bg-gray-3" />
          <div className="h-3.5 flex-1 animate-pulse rounded-md bg-gray-3" />
          <div className="h-3.5 w-24 animate-pulse rounded-md bg-gray-3" />
        </div>
      ))}
    </>
  );
}

function GlobalSearchDialogContent({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [commandValue, setCommandValue] = useState('');
  const [debouncedSearch] = useDebounce(search, 250);

  const { groups, isLoading } = useGlobalSearchResults(debouncedSearch, open);
  const commands = useSearchCommands({ query: debouncedSearch, open });
  const ask = useAskAssistantCommand(search);
  const assistantAvailable = useAssistantAvailable();
  const askFirst = ask !== null && searchCommandUtils.isSentence(search);

  const handleOpenChange = useCallback(
    (value: boolean) => {
      onOpenChange(value);
      if (!value) setSearch('');
    },
    [onOpenChange],
  );

  const navigateToItem = useCallback(
    (type: string, href: string) => {
      if (type === 'project') {
        const projectId = href.split('/projects/')[1]?.split('/')[0];
        if (projectId) projectCollectionUtils.setCurrentProject(projectId);
      }
      navigate(href);
      handleOpenChange(false);
    },
    [navigate, handleOpenChange],
  );

  const handleSelectResult = useCallback(
    (item: SearchResultItem) => {
      if (item.type !== 'folder') {
        recordAccess({
          id: item.id,
          type: item.type as AccessedItemType,
          label: item.label,
          href: item.href,
          status: item.status,
          folderName: item.folderName,
          projectName: item.projectName,
          iconBgColor: item.iconBgColor,
          iconTextColor: item.iconTextColor,
          iconLetter: item.iconLetter,
        });
      }
      navigateToItem(item.type, item.href);
    },
    [navigateToItem],
  );

  const runCommand = (command: SearchCommand) => {
    handleOpenChange(false);
    command.run();
  };

  const hasQuery = debouncedSearch.length > 0;
  const noResults =
    hasQuery &&
    !isLoading &&
    groups.length === 0 &&
    commands.length === 0 &&
    ask === null;

  const firstItemId = askFirst
    ? ask.id
    : groups.find((g) => !g.isLoading && g.items.length > 0)?.items[0]?.id ??
      commands[0]?.id ??
      '';

  useEffect(() => {
    setCommandValue(firstItemId);
  }, [firstItemId]);

  return (
    <CommandDialog
      open={open}
      onOpenChange={handleOpenChange}
      showCloseButton={false}
      shouldFilter={false}
      commandValue={commandValue}
      onCommandValueChange={setCommandValue}
      className="sm:max-w-[620px] h-[70vh] flex flex-col"
    >
      <div className="relative">
        <CommandInput
          placeholder={
            assistantAvailable
              ? t('Search or ask the Assistant')
              : t('Search pages, flows, tables…')
          }
          value={search}
          onValueChange={setSearch}
          containerClassName="border-b-0"
        />
        {search && (
          <button
            type="button"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-11 hover:text-gray-12 transition-colors"
            onClick={() => setSearch('')}
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>

      <CommandList className="flex-1 min-h-0 max-h-none overflow-y-auto!">
        {noResults && (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <p className="text-sm text-gray-11">{t('No results found.')}</p>
            <button
              type="button"
              className="text-xs text-accent-11 underline hover:no-underline"
              onClick={() => setSearch('')}
            >
              {t('Clear search')}
            </button>
          </div>
        )}

        {askFirst && (
          <CommandGroup>
            <CommandRow command={ask} onSelect={runCommand} />
          </CommandGroup>
        )}

        {groups.map((group, idx) => (
          <React.Fragment key={group.type}>
            {(idx > 0 || askFirst) && hasQuery && <CommandSeparator />}
            <CommandGroup heading={group.heading || undefined}>
              {group.isLoading ? (
                <SkeletonRows />
              ) : (
                group.items.map((item) => (
                  <CommandItem
                    key={item.id}
                    value={item.id}
                    onSelect={() => handleSelectResult(item)}
                    className="group flex items-center data-[selected=true]:bg-gray-4"
                  >
                    <SearchResultRow
                      item={item}
                      query={hasQuery ? debouncedSearch : undefined}
                    />
                    <CornerDownLeft className="ml-auto size-2 shrink-0 text-gray-11 opacity-0 transition-opacity group-data-[selected=true]:opacity-100" />
                  </CommandItem>
                ))
              )}
            </CommandGroup>
          </React.Fragment>
        ))}

        {commands.length > 0 && (
          <>
            {(groups.length > 0 || askFirst) && <CommandSeparator />}
            <CommandGroup heading={t('Actions')}>
              {commands.map((command) => (
                <CommandRow
                  key={command.id}
                  command={command}
                  onSelect={runCommand}
                />
              ))}
            </CommandGroup>
          </>
        )}

        {ask && !askFirst && (
          <>
            <CommandSeparator />
            <CommandGroup>
              <CommandRow command={ask} onSelect={runCommand} />
            </CommandGroup>
          </>
        )}
      </CommandList>

      <div className="flex items-center gap-4 border-t bg-gray-3/50 px-4 py-2.5 text-xs text-gray-11">
        <span className="flex items-center gap-1.5">
          <kbd className="inline-flex h-5 items-center rounded-md border bg-gray-1 px-1 font-mono">
            ↑
          </kbd>
          <kbd className="inline-flex h-5 items-center rounded-md border bg-gray-1 px-1 font-mono">
            ↓
          </kbd>
          {t('to navigate')}
        </span>
        <span className="flex items-center gap-1.5">
          <kbd className="inline-flex h-5 items-center rounded-md border bg-gray-1 px-1 font-mono">
            ↵
          </kbd>
          {t('to select')}
        </span>
        <span className="flex items-center gap-1.5">
          <kbd className="inline-flex h-5 items-center rounded-md border bg-gray-1 px-1.5 font-mono text-xs">
            esc
          </kbd>
          {t('to close')}
        </span>
      </div>
    </CommandDialog>
  );
}

function CommandRow({
  command,
  onSelect,
}: {
  command: SearchCommand;
  onSelect: (command: SearchCommand) => void;
}) {
  return (
    <CommandItem
      value={command.id}
      onSelect={() => onSelect(command)}
      className="group flex items-center gap-2 data-[selected=true]:bg-gray-4"
    >
      <command.icon className="size-4 shrink-0 text-gray-11" />
      <span className="min-w-0 flex-1 truncate">{command.label}</span>
      <CornerDownLeft className="ml-auto size-2 shrink-0 text-gray-11 opacity-0 transition-opacity group-data-[selected=true]:opacity-100" />
    </CommandItem>
  );
}

export function GlobalSearchProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { embedState } = useEmbedding();
  const { hideGlobalSearch } = embedState;

  useEffect(() => {
    if (hideGlobalSearch) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [hideGlobalSearch]);

  return (
    <GlobalSearchContext.Provider value={{ open, setOpen }}>
      {children}
      {!hideGlobalSearch && (
        <GlobalSearchDialogContent open={open} onOpenChange={setOpen} />
      )}
    </GlobalSearchContext.Provider>
  );
}
