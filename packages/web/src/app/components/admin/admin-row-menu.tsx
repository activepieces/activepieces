import { t } from 'i18next';
import { LucideIcon, MoreHorizontal } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { AdminControl, adminControl } from '@/lib/admin-control';

/**
 * The row-action pattern of every Admin table: one trailing ⋯ button,
 * destructive items last, after a separator. Same look as the project lists.
 * Items open their dialogs from `onSelect`, so the menu closes first.
 */
export function AdminRowMenu({ items, label, testId }: AdminRowMenuProps) {
  const shown = items.filter((item) => !item.hidden);
  const regular = shown.filter((item) => !item.destructive);
  const destructive = shown.filter((item) => item.destructive);
  if (shown.length === 0) {
    return null;
  }
  return (
    <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-xs"
            className="text-gray-11"
            aria-label={label ?? t('More actions')}
            data-testid={testId}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {regular.map((item) => (
            <Item key={item.label} item={item} />
          ))}
          {regular.length > 0 && destructive.length > 0 && (
            <DropdownMenuSeparator />
          )}
          {destructive.map((item) => (
            <Item key={item.label} item={item} />
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function Item({ item }: { item: AdminRowMenuItem }) {
  const Icon = item.icon;
  return (
    <DropdownMenuItem
      variant={item.destructive ? 'destructive' : 'default'}
      disabled={item.disabled}
      onSelect={item.onSelect}
      {...adminControl(item.controlId)}
    >
      <Icon />
      {item.label}
    </DropdownMenuItem>
  );
}

type AdminRowMenuItem = {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
  hidden?: boolean;
  controlId?: AdminControl;
};

type AdminRowMenuProps = {
  items: AdminRowMenuItem[];
  label?: string;
  testId?: string;
};
