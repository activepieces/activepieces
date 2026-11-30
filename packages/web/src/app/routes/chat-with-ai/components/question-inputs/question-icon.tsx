import { t } from 'i18next';
import {
  BarChart3,
  Bell,
  Bookmark,
  Bot,
  Briefcase,
  Building2,
  Calendar,
  CalendarClock,
  Check,
  CircleAlert,
  CircleCheck,
  Circle,
  CircleX,
  Clock,
  Cloud,
  CreditCard,
  Database,
  DollarSign,
  Download,
  Eye,
  File,
  FileText,
  Filter,
  Flag,
  Folder,
  Gift,
  Globe,
  Hash,
  Heart,
  Home,
  Image,
  Key,
  LineChart,
  Link,
  type LucideIcon,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Mic,
  Minus,
  Moon,
  Package,
  Pause,
  Pencil,
  Phone,
  PieChart,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Rocket,
  Search,
  Send,
  Server,
  Settings,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Smile,
  Sparkles,
  Square,
  Star,
  Sun,
  Table,
  Tag,
  Tags,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  TrendingUp,
  TriangleAlert,
  Truck,
  Upload,
  User,
  UserPlus,
  Users,
  Video,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { forwardRef, KeyboardEvent } from 'react';

import { LogoPlate } from '@/components/custom/logo-plate';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Input } from '@/components/ui/input';
import { PieceIconWithPieceName } from '@/features/pieces/components/piece-icon-from-name';
import { piecesHooks } from '@/features/pieces/hooks/pieces-hooks';
import { cn } from '@/lib/utils';

import { normalizePieceName } from '../../lib/message-parsers';

const ICON_MAP: Record<string, LucideIcon> = {
  mail: Mail,
  'message-square': MessageSquare,
  'message-circle': MessageCircle,
  send: Send,
  bell: Bell,
  calendar: Calendar,
  'calendar-clock': CalendarClock,
  clock: Clock,
  zap: Zap,
  database: Database,
  table: Table,
  'file-text': FileText,
  file: File,
  folder: Folder,
  globe: Globe,
  link: Link,
  hash: Hash,
  phone: Phone,
  smartphone: Smartphone,
  user: User,
  users: Users,
  'user-plus': UserPlus,
  tag: Tag,
  tags: Tags,
  filter: Filter,
  search: Search,
  check: Check,
  'check-circle': CircleCheck,
  x: X,
  'x-circle': CircleX,
  circle: Circle,
  'alert-triangle': TriangleAlert,
  'alert-circle': CircleAlert,
  info: CircleAlert,
  star: Star,
  heart: Heart,
  flag: Flag,
  bookmark: Bookmark,
  repeat: Repeat,
  'refresh-cw': RefreshCw,
  play: Play,
  pause: Pause,
  square: Square,
  settings: Settings,
  'sliders-horizontal': SlidersHorizontal,
  plus: Plus,
  minus: Minus,
  'trash-2': Trash2,
  pencil: Pencil,
  download: Download,
  upload: Upload,
  cloud: Cloud,
  server: Server,
  lock: Lock,
  key: Key,
  shield: Shield,
  eye: Eye,
  'dollar-sign': DollarSign,
  'credit-card': CreditCard,
  'bar-chart': BarChart3,
  'line-chart': LineChart,
  'pie-chart': PieChart,
  'trending-up': TrendingUp,
  image: Image,
  video: Video,
  mic: Mic,
  'map-pin': MapPin,
  truck: Truck,
  package: Package,
  gift: Gift,
  briefcase: Briefcase,
  building: Building2,
  home: Home,
  bot: Bot,
  sparkles: Sparkles,
  rocket: Rocket,
  'thumbs-up': ThumbsUp,
  'thumbs-down': ThumbsDown,
  smile: Smile,
  sun: Sun,
  moon: Moon,
  wifi: Wifi,
};

export function DynamicLucideIcon({
  name,
  className,
}: {
  name?: string;
  className?: string;
}) {
  const Icon = (name && ICON_MAP[name]) || Circle;
  return <Icon className={cn('size-4', className)} aria-hidden />;
}

export function OptionIcon({
  piece,
  icon,
  selected,
  variant,
}: {
  piece?: string;
  icon?: string;
  selected?: boolean;
  variant: 'grid' | 'list';
}) {
  if (piece) {
    return (
      <PieceIconWithPieceName
        pieceName={normalizePieceName(piece)}
        size={variant === 'grid' ? 'lg' : 'sm'}
        border={false}
        showTooltip={false}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center bg-gray-5 text-gray-11 transition-colors duration-(--dur-micro) ease-[ease]',
        variant === 'grid' ? 'size-10 rounded-xl' : 'size-8 rounded-md',
        selected &&
          (variant === 'grid'
            ? 'bg-accent-5 text-accent-11'
            : 'bg-gray-12 text-gray-1'),
      )}
    >
      <DynamicLucideIcon
        name={icon}
        className={variant === 'grid' ? 'size-5' : 'size-4'}
      />
    </span>
  );
}

export const ChoiceTile = forwardRef<HTMLButtonElement, ChoiceTileProps>(
  function ChoiceTile(
    { selected, label, piece, icon, tabIndex, onSelect, onKeyDown },
    ref,
  ) {
    return (
      <button
        ref={ref}
        type="button"
        role="radio"
        aria-checked={selected}
        tabIndex={tabIndex}
        onClick={onSelect}
        onKeyDown={onKeyDown}
        onBlur={(e) => delete e.currentTarget.dataset.quiet}
        className={cn(TILE_CLASS, selected && TILE_SELECTED_CLASS)}
      >
        <ChoiceLead piece={piece} icon={icon} />
        <TextWithTooltip tooltipMessage={label}>
          <span className="min-w-0 flex-1 truncate">{label}</span>
        </TextWithTooltip>
      </button>
    );
  },
);

export function ChoiceCustomTile({
  open,
  value,
  tabIndex,
  onOpen,
  onChange,
  onKeyDown,
  onFieldKeyDown,
  itemRef,
}: ChoiceCustomTileProps) {
  if (open) {
    return (
      <div
        className={cn(
          TILE_CLASS,
          TILE_SELECTED_CLASS,
          'cursor-text focus-within:ring-1 focus-within:ring-gray-8',
        )}
      >
        <Plus aria-hidden className="size-4 shrink-0 text-gray-9" />
        <Input
          ref={itemRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onFieldKeyDown}
          placeholder={t('Something else…')}
          aria-label={t('Something else…')}
          className="h-5 flex-1 border-0 bg-transparent p-0 text-sm text-gray-12 shadow-none placeholder:text-gray-9 focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent"
        />
      </div>
    );
  }
  return (
    <button
      ref={itemRef}
      type="button"
      role="radio"
      aria-checked={false}
      tabIndex={tabIndex}
      onClick={onOpen}
      onKeyDown={onKeyDown}
      className={cn(TILE_CLASS, 'border-dashed border-gray-7 text-gray-9')}
    >
      <Plus aria-hidden className="size-4 shrink-0 text-gray-9" />
      <span>{t('Something else…')}</span>
    </button>
  );
}

export function ChoiceLead({ piece, icon }: { piece?: string; icon?: string }) {
  if (piece) return <PieceChoiceLogo piece={piece} />;
  return (
    <span
      aria-hidden
      className="flex size-5.5 shrink-0 items-center justify-center"
    >
      {icon && (
        <DynamicLucideIcon name={icon} className="size-4 text-gray-11" />
      )}
    </span>
  );
}

function PieceChoiceLogo({ piece }: { piece: string }) {
  const { summary } = piecesHooks.usePieceSummary({
    name: normalizePieceName(piece),
  });
  return (
    <LogoPlate
      src={summary?.logoUrl}
      alt=""
      size="xs"
      className="size-5.5 bg-transparent"
      innerClassName="p-0"
    />
  );
}

const TILE_CLASS =
  'flex h-14 min-w-0 grow basis-50 cursor-pointer items-center gap-3 rounded-lg border border-gray-6 px-3.5 text-start text-sm text-gray-12 outline-none transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 focus-visible:ring-1 focus-visible:ring-gray-8 data-quiet:focus-visible:ring-0';

const TILE_SELECTED_CLASS = 'border-accent-5 bg-accent-2 hover:bg-accent-2';

type ChoiceTileProps = {
  selected: boolean;
  label: string;
  piece?: string;
  icon?: string;
  tabIndex?: number;
  onSelect: () => void;
  onKeyDown?: (e: KeyboardEvent<HTMLButtonElement>) => void;
};

type ChoiceCustomTileProps = {
  open: boolean;
  value: string;
  tabIndex?: number;
  onOpen: () => void;
  onChange: (value: string) => void;
  onKeyDown?: (e: KeyboardEvent<HTMLButtonElement>) => void;
  onFieldKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
  itemRef: (el: HTMLElement | null) => void;
};
