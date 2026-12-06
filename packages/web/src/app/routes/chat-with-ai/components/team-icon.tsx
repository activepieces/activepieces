import {
  Code,
  Headset,
  LucideIcon,
  Megaphone,
  Settings2,
  TrendingUp,
  UsersRound,
  Wallet,
} from 'lucide-react';

import { cn } from '@/lib/utils';

export function TeamIcon({
  teamId,
  className,
}: {
  teamId: string;
  className?: string;
}) {
  const Icon = TEAM_ICONS[teamId] ?? UsersRound;
  return <Icon aria-hidden className={cn('shrink-0', className)} />;
}

const TEAM_ICONS: Record<string, LucideIcon> = {
  sales: TrendingUp,
  marketing: Megaphone,
  support: Headset,
  operations: Settings2,
  engineering: Code,
  people: UsersRound,
  finance: Wallet,
};
