import { t } from 'i18next';
import { Menu, Search } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';

import { Shortcut } from '@/components/custom/shortcut';
import { useEmbedding } from '@/components/providers/embed-provider';
import { Button } from '@/components/ui/button';
import { useSidebar } from '@/components/ui/sidebar-shadcn';

import { useGlobalSearch } from '../global-search/global-search-context';

import { AssistantToggle } from './assistant-column';
import { ScopePicker } from './scope-picker';
import { useHeaderSlot } from './shell-header-content';

export function ShellHeader() {
  const slotRef = useRef<HTMLDivElement>(null);
  const { isMobile, setOpenMobile } = useSidebar();
  const { setOpen: setSearchOpen } = useGlobalSearch();
  const { hideGlobalSearch } = useEmbedding().embedState;

  useLayoutEffect(() => {
    useHeaderSlot.setState({ slot: slotRef.current });
    return () => useHeaderSlot.setState({ slot: null });
  }, []);

  return (
    <header className="@container/header flex h-14 shrink-0 items-center gap-2 border-b border-gray-6 px-6 max-md:h-12 max-md:gap-1 max-md:px-2">
      {isMobile && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('Open menu')}
          onClick={() => setOpenMobile(true)}
        >
          <Menu />
        </Button>
      )}
      {!isMobile && <ScopePicker />}
      <div
        ref={slotRef}
        className="flex min-w-0 flex-1 items-center gap-2 max-md:px-1"
      />
      {!isMobile && !hideGlobalSearch && (
        <Button
          variant="outline"
          size="sm"
          aria-label={t('Search')}
          className="w-48 shrink-0 justify-start text-gray-11 @max-4xl/header:w-auto"
          onClick={() => setSearchOpen(true)}
        >
          <Search />
          <span className="flex-1 text-left font-normal @max-4xl/header:hidden">
            {t('Search')}
          </span>
          <Shortcut
            variant="compact"
            shortcutKey="K"
            withCtrl
            className="@max-4xl/header:hidden"
          />
        </Button>
      )}
      {!isMobile && <AssistantToggle />}
    </header>
  );
}
