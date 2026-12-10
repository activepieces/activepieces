import { isNil } from '@activepieces/shared';
import { ReactNode } from 'react';
import { Link, matchPath, useLocation } from 'react-router-dom';

import { useEmbedding } from '@/components/providers/embed-provider';
import { cn, DASHBOARD_CONTENT_PADDING_X } from '@/lib/utils';

import { PageWidth, pageWidth } from './page-width';
import { projectNavUtils, useProjectNavItems } from './project-nav';

export function ProjectPageHeader({
  title,
  actions,
  width = 'full',
}: {
  title: string;
  actions?: ReactNode;
  width?: PageWidth;
}) {
  const { embedState } = useEmbedding();
  const embedded = embedState.isEmbedded;
  const showNav = embedded && !embedState.hideSideNav;

  if (embedded && !showNav && isNil(actions)) {
    return null;
  }

  return (
    <header
      className={cn(
        'flex min-h-16 shrink-0 items-center gap-4 pt-4 pb-2',
        pageWidth[width],
        DASHBOARD_CONTENT_PADDING_X,
      )}
    >
      {showNav ? (
        <ProjectNavStrip />
      ) : embedded ? null : (
        <h1 className="min-w-0 truncate text-xl font-semibold tracking-tight text-gray-12 [text-wrap:balance]">
          {title}
        </h1>
      )}
      {!isNil(actions) && (
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {actions}
        </div>
      )}
    </header>
  );
}

function ProjectNavStrip() {
  const items = useProjectNavItems();
  const { pathname } = useLocation();
  return (
    <nav className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
      <ul className="flex items-center gap-1">
        {items.map((item) => {
          const active =
            matchPath(
              { path: item.activeOn ?? item.to, end: false },
              pathname,
            ) !== null;
          return (
            <li key={item.id} className="shrink-0">
              <Link
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-gray-11 transition-colors duration-(--dur-micro) ease-(--ease-ap-out) outline-none hover:bg-gray-3 hover:text-gray-12 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-gray-9',
                  active && 'bg-gray-4 text-gray-12 hover:bg-gray-4',
                )}
              >
                <item.icon className="size-4 shrink-0" />
                {item.label}
                {!isNil(item.count) && item.count > 0 && (
                  <span className="rounded-full bg-gray-5 px-1.5 text-xs leading-5 tabular-nums text-gray-12">
                    {projectNavUtils.formatCount(item.count)}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
