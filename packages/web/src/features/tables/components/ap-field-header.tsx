import { Permission } from '@activepieces/core-utils';
import { FieldType } from '@activepieces/shared';
import { ChevronDown, GripVertical } from 'lucide-react';
import { useState } from 'react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { cn } from '@/lib/utils';

import { ClientField } from '../stores/store/ap-tables-client-state';
import { FieldHeaderContext, tablesUtils } from '../utils/utils';

import { useTableState } from './ap-table-state-provider';
import ApFieldActionMenuItemRenderer, {
  FieldActionType,
} from './field-action-menu-item-renderer';

type ApFieldHeaderProps = {
  field: ClientField & { index: number };
};

export function ApFieldHeader({ field }: ApFieldHeaderProps) {
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const [popoverContent, setPopoverContent] = useState<React.ReactNode>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const lockedByOtherUser = useTableState((state) => state.lockedByOtherUser);
  const userHasTableWritePermission = useAuthorization().checkAccess(
    Permission.WRITE_TABLE,
  );
  const canEdit = userHasTableWritePermission && !lockedByOtherUser;
  const hasActions = canEdit;
  // Numbers and dates are right aligned in their cells; the header follows.
  const alignEnd = END_ALIGNED_TYPES.includes(field.type);

  return (
    <FieldHeaderContext.Provider
      value={{
        setIsPopoverOpen,
        setPopoverContent,
        field,
        userHasTableWritePermission: canEdit,
      }}
    >
      <DropdownMenu open={isMenuOpen} onOpenChange={setIsMenuOpen}>
        <div
          onClick={() => hasActions && setIsMenuOpen(true)}
          className={cn(
            'group relative h-full w-full flex items-center justify-between gap-2 px-3 text-xs font-medium text-gray-11',
            alignEnd && 'flex-row-reverse pr-2',
            hasActions && 'hover:bg-gray-3 cursor-pointer',
            isMenuOpen && 'bg-gray-3',
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            {canEdit && (
              <GripVertical
                onClick={(e) => e.stopPropagation()}
                aria-hidden
                className="size-3.5 shrink-0 cursor-grab opacity-0 group-hover:opacity-100 active:cursor-grabbing"
              />
            )}
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  className="flex shrink-0 [&_svg]:size-3.5"
                  aria-label={tablesUtils.getFieldTypeLabel(field.type)}
                >
                  {tablesUtils.getColumnIcon(field.type)}
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {tablesUtils.getFieldTypeLabel(field.type)}
              </TooltipContent>
            </Tooltip>
            <span className="min-w-0 truncate text-gray-12" title={field.name}>
              {field.name}
            </span>
          </div>
          {hasActions && <ChevronDown className="size-3.5 shrink-0" />}
          <DropdownMenuTrigger asChild>
            <span
              className="absolute inset-0 pointer-events-none"
              aria-hidden
            />
          </DropdownMenuTrigger>
        </div>
        {hasActions && (
          <DropdownMenuContent
            noAnimationOnOut={true}
            onCloseAutoFocus={(e) => e.preventDefault()}
            align="start"
            className="w-56"
          >
            <ApFieldActionMenuItemRenderer action={FieldActionType.RENAME} />
            <DropdownMenuSeparator />
            <ApFieldActionMenuItemRenderer action={FieldActionType.DELETE} />
          </DropdownMenuContent>
        )}
      </DropdownMenu>
      <Popover open={isPopoverOpen} onOpenChange={setIsPopoverOpen}>
        <PopoverTrigger asChild>
          <div className="absolute inset-0 pointer-events-none"></div>
        </PopoverTrigger>
        <PopoverContent align="start" className="p-3">
          {popoverContent}
        </PopoverContent>
      </Popover>
    </FieldHeaderContext.Provider>
  );
}

const END_ALIGNED_TYPES: FieldType[] = [
  FieldType.NUMBER,
  FieldType.DATE,
  FieldType.DATETIME,
];
