import { t } from 'i18next';
import { Ellipsis } from 'lucide-react';

import { ChatMenuItem } from '@/app/components/chat-panel/chat-menu-item';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export const HeaderMoreMenu = ({ children }: { children: React.ReactNode }) => (
  <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t('More actions')}
        data-testid="builder-header-more"
      >
        <Ellipsis className="size-4" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="min-w-48">
      {children}
      <ChatMenuItem />
    </DropdownMenuContent>
  </DropdownMenu>
);
