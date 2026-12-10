import { t } from 'i18next';
import { ArrowLeft } from 'lucide-react';
import {
  ReactNode,
  useContext,
  useLayoutEffect,
  useState,
  createContext,
} from 'react';
import { createPortal } from 'react-dom';
import { Link, matchPath, useLocation } from 'react-router-dom';

import { useEmbedding } from '@/components/providers/embed-provider';
import { cn } from '@/lib/utils';

import { adminDocs } from './admin-docs';
import { adminLayout } from './admin-layout';
import { AdminResource, AdminResources } from './admin-resources';
import {
  AdminSection,
  AdminSectionId,
  AdminTab,
  useAdminSection,
} from './admin-sections';
import { adminSurface } from './admin-surface';
import { AdminTabs } from './admin-tabs';

export function AdminPage({
  width = 'full',
  fill = false,
  footer,
  className,
  children,
}: AdminPageProps) {
  const lock = useAdminPageLock();
  const claim = lock?.claim;
  const [headerTarget, setHeaderTarget] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => claim?.(), [claim]);
  return (
    <div
      data-slot="admin-page"
      className={cn(
        adminSurface.page,
        'flex w-full flex-col',
        fill ? 'h-full min-h-0' : 'flex-1',
      )}
    >
      <div
        className={cn(
          'flex w-full flex-1 flex-col gap-6 px-4 py-6 md:px-6',
          fill && 'min-h-0',
          WIDTH_CLASS[width],
          className,
        )}
      >
        <AdminPageHeaderSlotContext.Provider
          value={lock ? { target: headerTarget } : null}
        >
          {lock ? (
            <>
              <div
                ref={setHeaderTarget}
                data-slot="admin-page-lock-header"
                className="contents"
              />
              {lock.callout}
              <AdminPageLockContext.Provider value={null}>
                <div
                  inert
                  aria-hidden
                  data-slot="admin-page-lock-preview"
                  className="pointer-events-none flex min-h-0 flex-1 select-none flex-col gap-6 opacity-50 grayscale mask-b-from-40%"
                >
                  {children}
                </div>
              </AdminPageLockContext.Provider>
            </>
          ) : (
            children
          )}
        </AdminPageHeaderSlotContext.Provider>
      </div>
      {!lock && footer}
    </div>
  );
}

export function AdminSectionScope({
  id,
  children,
}: {
  id: AdminSectionId;
  children: ReactNode;
}) {
  const section = useAdminSection(id);
  const { pathname } = useLocation();
  const header = section ? sectionHeader({ section, pathname }) : null;
  return (
    <AdminSectionContext.Provider value={header}>
      {children}
    </AdminSectionContext.Provider>
  );
}

export function AdminPageHeader({
  title,
  description,
  back,
  badge,
  resources,
  children,
}: AdminPageHeaderProps) {
  const { embedState } = useEmbedding();
  const headerSlot = useContext(AdminPageHeaderSlotContext);
  const lock = useAdminPageLock();
  const scopedHeader = useContext(AdminSectionContext);
  const fromSection = back ? null : scopedHeader;
  const locked = headerSlot !== null || lock !== null;
  const actions = locked ? null : children;
  const content = headerContent({
    title: title ?? fromSection?.title,
    description: description ?? fromSection?.description,
    back,
    badge,
    resources: resources ?? fromSection?.resources,
    tabs: fromSection?.tabs,
    tabsLabel: fromSection?.title,
    actions,
    hidden: embedState.hidePageHeader,
    embedded: embedState.isEmbedded,
  });
  if (headerSlot === null) {
    return content;
  }
  return headerSlot.target ? createPortal(content, headerSlot.target) : null;
}

function sectionHeader({
  section,
  pathname,
}: {
  section: AdminSection;
  pathname: string;
}): AdminSectionHeader {
  const tabs = (section.tabs ?? []).filter((tab) => !tab.hidden);
  const activeTab = tabs.find(
    (tab) =>
      matchPath({ path: tab.to, end: tab.end ?? false }, pathname) !== null,
  );
  const docsPath = activeTab?.docsPath ?? section.docsPath;
  const resources: AdminResource[] = docsPath
    ? [
        {
          kind: 'doc',
          label: () => t('Docs'),
          url: adminDocs.url(docsPath),
          control: activeTab?.docsPath ? undefined : section.docsControl,
        },
      ]
    : [];
  return {
    title: section.title,
    description: activeTab?.description ?? section.description,
    resources,
    tabs: tabs.length > 1 ? tabs : undefined,
  };
}

function headerContent({
  title,
  description,
  back,
  badge,
  resources,
  tabs,
  tabsLabel,
  actions,
  hidden,
  embedded,
}: Omit<AdminPageHeaderProps, 'children'> & {
  tabs: AdminTab[] | undefined;
  tabsLabel: string | undefined;
  actions: ReactNode;
  hidden: boolean;
  embedded: boolean;
}): ReactNode {
  const tabBar = tabs ? (
    <AdminTabs tabs={tabs} label={tabsLabel ?? t('Sections')} />
  ) : null;
  if (hidden) {
    if (!back && !actions && !tabBar) {
      return null;
    }
    return (
      <div
        data-slot="admin-page-actions"
        className="flex shrink-0 flex-col gap-4"
      >
        {(back || actions) && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {back && <AdminBackLink back={back} />}
            {actions && (
              <div className="ml-auto flex flex-wrap items-center gap-2">
                {actions}
              </div>
            )}
          </div>
        )}
        {tabBar}
      </div>
    );
  }
  const hasResources =
    !embedded && resources !== undefined && resources.length > 0;

  return (
    <header
      data-slot="admin-page-header"
      className="flex shrink-0 flex-col gap-2"
    >
      {back && <AdminBackLink back={back} />}
      {(title || badge || hasResources || actions) && (
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {typeof title === 'string' ? (
              <h1 className="min-w-0 break-words text-xl font-semibold tracking-tight text-balance text-gray-12">
                {title}
              </h1>
            ) : (
              title
            )}
            {badge}
          </div>
          {(hasResources || actions) && (
            <div className="flex flex-wrap items-center gap-2">
              {hasResources && <AdminResources resources={resources} />}
              {actions}
            </div>
          )}
        </div>
      )}
      {description && (
        <div className="max-w-prose text-sm text-pretty text-gray-11">
          {description}
        </div>
      )}
      {tabBar && <div className="pt-4">{tabBar}</div>}
    </header>
  );
}

export function AdminSection({
  title,
  description,
  aside,
  action,
  className,
  children,
}: AdminSectionProps) {
  return (
    <section className={cn('flex flex-col gap-4', className)}>
      {(title || action) && (
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div className={cn('flex min-w-0 flex-col gap-1', aside && 'flex-1')}>
            {title && (
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <h2 className="text-base font-semibold text-gray-12">
                  {title}
                </h2>
                {aside}
              </div>
            )}
            {description && (
              <p className="text-sm text-gray-11">{description}</p>
            )}
          </div>
          {action && <div className="flex items-center gap-2">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

function AdminBackLink({ back }: { back: AdminPageBack }) {
  return (
    <Link
      to={back.to}
      className="inline-flex w-fit items-center gap-1 text-sm font-medium text-gray-11 hover:text-gray-12"
    >
      <ArrowLeft className="size-4" />
      {back.label}
    </Link>
  );
}

const WIDTH_CLASS: Record<AdminPageWidth, string> = {
  full: '',
  content: adminLayout.contentWidth,
};

export function useAdminPageLock() {
  return useContext(AdminPageLockContext);
}

export const AdminPageLockContext = createContext<AdminPageLock | null>(null);

const AdminSectionContext = createContext<AdminSectionHeader | null>(null);

export const AdminPageHeaderSlotContext =
  createContext<AdminPageHeaderSlot | null>(null);

type AdminPageBack = { label: string; to: string };

type AdminSectionHeader = {
  title: string;
  description: string;
  resources: AdminResource[];
  tabs: AdminTab[] | undefined;
};

type AdminPageWidth = 'full' | 'content';

type AdminPageProps = {
  width?: AdminPageWidth;
  fill?: boolean;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
};

type AdminPageHeaderProps = {
  title?: ReactNode;
  description?: ReactNode;
  back?: AdminPageBack;
  badge?: ReactNode;
  resources?: AdminResource[];
  children?: ReactNode;
};

type AdminSectionProps = {
  title?: ReactNode;
  description?: ReactNode;
  aside?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
};

type AdminPageHeaderSlot = {
  target: HTMLElement | null;
};

type AdminPageLock = {
  callout: ReactNode;
  claim: () => void;
};
