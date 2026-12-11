import { isNil } from '@activepieces/core-utils';
import { ApEdition, ApFlagId, PlatformRole } from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  ChevronsUpDown,
  CreditCard,
  Languages,
  LogOut,
  SunMoon,
  UserCogIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { UserAvatar } from '@/components/custom/user-avatar';
import { useEmbedding } from '@/components/providers/embed-provider';
import {
  ThemePreference,
  useTheme,
} from '@/components/providers/theme-provider';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar-shadcn';
import { SidebarUsageLimits } from '@/features/billing';
import { flagsHooks } from '@/hooks/flags-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { localesMap } from '@/lib/locale-utils';
import { cn } from '@/lib/utils';

import { HelpAndFeedback } from '../help-and-feedback';

import { sidebarStyles } from './sidebar-styles';

export function SidebarUser() {
  const { embedState } = useEmbedding();
  const { data: user } = userHooks.useCurrentUser();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { state, isMobile, setOpenMobile } = useSidebar();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const isCollapsed = state === 'collapsed' && !isMobile;

  if (!user || embedState.isEmbedded) {
    return null;
  }

  const fullName = `${user.firstName} ${user.lastName}`;

  const handleLogout = () => {
    userHooks.invalidateCurrentUser(queryClient);
    authenticationSession.logOut();
    navigate('/sign-in');
  };

  const goTo = (path: string) => {
    setOpenMobile(false);
    navigate(path);
  };
  const showBilling =
    user.platformRole === PlatformRole.ADMIN && edition !== ApEdition.COMMUNITY;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu modal>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              data-testid="sidebar-user-menu"
              size="lg"
              tooltip={fullName}
              className="h-10 p-1 pr-2 data-[state=open]:bg-gray-4"
              onClick={(event) => event.stopPropagation()}
            >
              <span className="flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full">
                <UserAvatar
                  className={cn('size-full object-cover', {
                    'scale-150': isNil(user.imageUrl),
                  })}
                  name={fullName}
                  email={user.email}
                  imageUrl={user.imageUrl}
                  size={24}
                  disableTooltip={true}
                />
              </span>
              <span
                className={cn(
                  'flex min-w-0 flex-1 flex-col',
                  sidebarStyles.labelFade,
                )}
              >
                <SidebarRowText
                  text={fullName}
                  className="font-medium text-gray-12"
                  plain={isCollapsed}
                />
                <SidebarRowText
                  text={user.email}
                  className="text-xs text-gray-11"
                  plain={isCollapsed}
                />
              </span>
              <ChevronsUpDown
                className={cn('ml-auto text-gray-9', sidebarStyles.labelFade)}
              />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className={cn(
              'w-(--radix-dropdown-menu-trigger-width) min-w-60',
              sidebarStyles.menuSurface,
            )}
            side="top"
            align="start"
            sideOffset={8}
          >
            <DropdownMenuLabel className="flex flex-col items-start gap-2 px-2 py-1.5 font-normal">
              <span className="flex w-full min-w-0 items-center gap-2.5">
                <UserAvatar
                  className="size-8 shrink-0 overflow-hidden rounded-full object-cover"
                  name={fullName}
                  email={user.email}
                  imageUrl={user.imageUrl}
                  size={32}
                  disableTooltip={true}
                />
                <span className="flex min-w-0 flex-col">
                  <SidebarRowText
                    text={fullName}
                    className="text-sm font-medium text-gray-12"
                  />
                  <SidebarRowText
                    text={user.email}
                    className="text-xs text-gray-11"
                  />
                </span>
              </span>
              <Badge variant="secondary">
                {platformRoleLabel(user.platformRole)}
              </Badge>
              <SidebarUsageLimits inMenu />
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={() => goTo('/settings/you/profile')}>
                <UserCogIcon className="size-4" />
                {t('Account settings')}
              </DropdownMenuItem>
              {showBilling && (
                <DropdownMenuItem onClick={() => goTo('/settings/org/billing')}>
                  <CreditCard className="size-4" />
                  {t('Billing')}
                </DropdownMenuItem>
              )}
              <ThemeMenu />
              <LanguageMenu />
              <HelpAndFeedback />
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleLogout}>
              <LogOut className="size-4" />
              {t('Sign out')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function SidebarRowText({
  text,
  className,
  plain = false,
}: {
  text: string;
  className: string;
  plain?: boolean;
}) {
  if (plain) {
    return <span className={cn('truncate', className)}>{text}</span>;
  }
  return (
    <TextWithTooltip tooltipMessage={text}>
      <span className={className}>{text}</span>
    </TextWithTooltip>
  );
}

function ThemeMenu() {
  const { preference, setPreference } = useTheme();
  const options: { value: ThemePreference; label: string }[] = [
    { value: 'light', label: t('Light') },
    { value: 'dark', label: t('Dark') },
    { value: 'system', label: t('System') },
  ];
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <SunMoon className="size-4" />
        {t('Theme')}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-40">
        <DropdownMenuRadioGroup
          value={preference}
          onValueChange={(value) => {
            const next = options.find((option) => option.value === value);
            if (next) setPreference(next.value);
          }}
        >
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

function LanguageMenu() {
  const { i18n } = useTranslation();
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Languages className="size-4" />
        {t('Language')}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-44">
        <DropdownMenuRadioGroup
          value={i18n.language}
          onValueChange={(value) => {
            i18n.changeLanguage(value).catch(() => undefined);
          }}
        >
          {Object.entries(localesMap).map(([value, label]) => (
            <DropdownMenuRadioItem key={value} value={value}>
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

function platformRoleLabel(role: PlatformRole): string {
  if (role === PlatformRole.ADMIN) {
    return t('Admin');
  }
  if (role === PlatformRole.OPERATOR) {
    return t('Operator');
  }
  return t('Member');
}
