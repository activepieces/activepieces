import { isNil } from '@activepieces/core-utils';
import { UserStatus } from '@activepieces/shared';
import { t } from 'i18next';
import { ArrowUpRight, Lock } from 'lucide-react';
import { ReactNode, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { SearchInput } from '@/components/custom/search-input';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { projectMembersHooks } from '@/features/members';
import {
  settingsCatalog,
  settingsHighlight,
  SettingsPageId,
} from '@/features/settings-nav';
import { cn } from '@/lib/utils';

import {
  SettingsNav,
  SettingsNavGroup,
  VisibleSettingsPage,
} from './use-settings-nav';

export function SettingsRail({ nav }: { nav: SettingsNav }) {
  const [query, setQuery] = useState('');
  return (
    <div className="flex flex-col gap-4">
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder={t('Search settings')}
        aria-label={t('Search settings')}
        data-testid="settings-search"
      />
      {query.trim() === '' ? (
        <nav aria-label={t('Settings')} className="flex flex-col gap-4">
          {nav.groups.map((group) => (
            <RailGroup key={group.id} group={group} nav={nav} />
          ))}
        </nav>
      ) : (
        <SearchResults nav={nav} query={query} onPick={() => setQuery('')} />
      )}
    </div>
  );
}

function RailGroup({
  group,
  nav,
}: {
  group: SettingsNavGroup;
  nav: SettingsNav;
}) {
  const { pathname } = useLocation();
  const activeId = settingsCatalog.pageForPath(pathname)?.id;
  return (
    <div className="flex flex-col gap-0.5">
      <TextWithTooltip tooltipMessage={group.label}>
        <h3 className="truncate px-2.5 pb-1 text-xs font-medium text-gray-11">
          {group.label}
        </h3>
      </TextWithTooltip>
      {group.id === 'org'
        ? nav.orgAreas.map((area) => {
            const open = area.items.some((item) => item.id === activeId);
            const [first] = area.items;
            return (
              <div key={area.id} className="flex flex-col gap-0.5">
                <RailLink
                  to={first.path}
                  label={area.label}
                  active={open && area.items.length === 1}
                  expanded={open && area.items.length > 1}
                  locked={area.items.every((item) => item.locked)}
                  testId={`settings-rail-${area.id}`}
                />
                {open &&
                  area.items.length > 1 &&
                  area.items.map((item) => (
                    <RailLink
                      key={item.id}
                      to={item.path}
                      label={item.label}
                      active={item.id === activeId}
                      locked={item.locked}
                      nested
                      testId={`settings-rail-${item.id}`}
                    />
                  ))}
              </div>
            );
          })
        : group.items.map((item) => (
            <RailLink
              key={item.id}
              to={item.path}
              label={item.label}
              active={item.id === activeId}
              locked={item.locked}
              opensPage={OPENS_PAGE.includes(item.id)}
              trailing={item.id === 'space-members' ? <MembersCount /> : null}
              testId={`settings-rail-${item.id}`}
            />
          ))}
    </div>
  );
}

function RailLink({
  to,
  label,
  active,
  expanded,
  locked,
  nested,
  opensPage,
  trailing,
  testId,
}: {
  trailing?: ReactNode;
  to: string;
  label: string;
  active: boolean;
  expanded?: boolean;
  locked?: boolean;
  nested?: boolean;
  opensPage?: boolean;
  testId: string;
}) {
  return (
    <Link
      to={to}
      data-testid={testId}
      aria-current={active ? 'page' : undefined}
      aria-expanded={expanded}
      className={cn(
        'flex h-8 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-gray-11 transition-colors duration-(--dur-micro) ease-(--ease-ap-out) outline-none hover:bg-gray-3 hover:text-gray-12 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-gray-9',
        nested && 'pl-6',
        expanded && 'text-gray-12',
        active && 'bg-gray-4 text-gray-12 hover:bg-gray-4',
      )}
    >
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {trailing}
      {locked && (
        <Lock aria-label={t('Locked')} className="size-3.5 shrink-0" />
      )}
      {opensPage && (
        <ArrowUpRight
          aria-label={t('Opens a page')}
          className="size-3.5 shrink-0"
        />
      )}
    </Link>
  );
}

function MembersCount() {
  const { projectMembers } = projectMembersHooks.useProjectMembers();
  const count = projectMembers?.filter(
    (member) => member.user.status === UserStatus.ACTIVE,
  ).length;
  if (isNil(count)) {
    return null;
  }
  return (
    <span className="text-xs font-normal tabular-nums text-gray-11">
      {count}
    </span>
  );
}

function SearchResults({
  nav,
  query,
  onPick,
}: {
  nav: SettingsNav;
  query: string;
  onPick: () => void;
}) {
  const navigate = useNavigate();
  const results = search({ nav, query });
  if (results.length === 0) {
    return (
      <p className="px-2.5 text-sm text-gray-11">{t('No settings match')}</p>
    );
  }
  return (
    <ul aria-label={t('Search results')} className="flex flex-col gap-0.5">
      {results.map((result) => (
        <li key={result.id}>
          <button
            type="button"
            onClick={() => {
              const path = settingsHighlight.pathFor(result.id);
              if (path) {
                navigate(path);
              }
              onPick();
            }}
            className="flex w-full flex-col items-start gap-0.5 rounded-lg px-2.5 py-1.5 text-left outline-none transition-colors duration-(--dur-micro) hover:bg-gray-3 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-gray-9"
          >
            <span className="text-sm font-medium text-gray-12">
              {result.label}
            </span>
            <span className="text-xs text-gray-11">{result.where}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function search({
  nav,
  query,
}: {
  nav: SettingsNav;
  query: string;
}): SearchResult[] {
  const needle = query.trim().toLowerCase();
  const byPage = new Map<string, VisibleSettingsPage>(
    nav.pages.map((page) => [page.id, page]),
  );
  const groupLabel = (page: VisibleSettingsPage) =>
    nav.groups.find((group) => group.id === page.group)?.label ?? '';
  const settings = settingsCatalog.settings.flatMap((setting) => {
    const page = byPage.get(setting.page);
    if (!page) {
      return [];
    }
    const label = setting.label();
    const haystack = [label, page.label, setting.keywords ?? '']
      .join(' ')
      .toLowerCase();
    return haystack.includes(needle)
      ? [
          {
            id: setting.id,
            label,
            where: `${groupLabel(page)} · ${page.label}`,
          },
        ]
      : [];
  });
  const pages = nav.pages
    .filter(
      (page) =>
        page.label.toLowerCase().includes(needle) &&
        !settings.some((item) => item.label === page.label),
    )
    .map((page) => ({
      id: page.id,
      label: page.label,
      where: groupLabel(page),
    }));
  return [...settings, ...pages].slice(0, MAX_RESULTS);
}

const OPENS_PAGE: SettingsPageId[] = ['space-ai-clients'];
const MAX_RESULTS = 12;

type SearchResult = { id: string; label: string; where: string };
