import { AdminChangeText, AdminChangeValue } from '@activepieces/core-utils';
import { ColorName, PROJECT_COLOR_PALETTE } from '@activepieces/shared';
import i18next, { t } from 'i18next';

import { formatUtils } from '@/lib/format-utils';

import { adminChangeFormat } from '../../lib/admin-change-format';

export function AdminChangeValueView({
  value,
  oneLine = false,
}: {
  value: AdminChangeValue;
  oneLine?: boolean;
}) {
  switch (value.type) {
    case 'color':
      return value.hex === null ? (
        <span>{t('Default')}</span>
      ) : (
        <Swatch
          color={value.hex}
          name={adminChangeFormat.colorName(value.hex)}
          tooltip={value.hex}
        />
      );
    case 'projectColor': {
      const color = PROJECT_COLOR_PALETTE[value.color as ColorName];
      return color ? (
        <Swatch color={color.color} name={projectColorName(value.color)} />
      ) : (
        <span>{t('Custom color')}</span>
      );
    }
    case 'list':
      return (
        <Text text={listText(value.items, value.total)} oneLine={oneLine} />
      );
    default:
      return <Text text={plain(value)} oneLine={oneLine} />;
  }
}

function Text({ text, oneLine }: { text: string; oneLine: boolean }) {
  return oneLine ? (
    <span className="block truncate" title={text}>
      {text}
    </span>
  ) : (
    <span className="line-clamp-2 break-words">{text}</span>
  );
}

function plain(value: AdminChangeValue): string {
  switch (value.type) {
    case 'text':
      return value.text;
    case 'switch':
      return value.on ? t('On') : t('Off');
    case 'number':
      return formatUtils.formatNumber(value.value);
    case 'limit':
      return value.value === null
        ? t('No limit')
        : formatUtils.formatNumber(value.value);
    case 'secret':
      return `••••${value.last4}`;
    case 'time':
      return value.at === null ? t('Never') : relative(value.at);
    case 'label':
      return adminChangeFormat.text(value.label);
    default:
      return '';
  }
}

function listText(
  items: Array<string | AdminChangeText>,
  total: number,
): string {
  if (items.length === 0) return t('None');
  const shown = items
    .slice(0, LIST_PREVIEW)
    .map((item) =>
      typeof item === 'string' ? item : adminChangeFormat.text(item),
    )
    .join(', ');
  const more = total - Math.min(items.length, LIST_PREVIEW);
  return more > 0 ? t('{shown} +{more} more', { shown, more }) : shown;
}

function relative(at: string): string {
  const seconds = (new Date(at).getTime() - Date.now()) / 1000;
  const unit = UNITS.find(([, size]) => Math.abs(seconds) >= size) ?? [
    'second',
    1,
  ];
  return new Intl.RelativeTimeFormat(i18next.language, {
    numeric: 'auto',
  }).format(Math.round(seconds / unit[1]), unit[0]);
}

function Swatch({
  color,
  name,
  tooltip,
}: {
  color: string;
  name: string;
  tooltip?: string;
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5" title={tooltip}>
      <span
        aria-hidden
        className="size-3 shrink-0 rounded-[3px] border border-gray-7 dark:border-gray-10"
        style={{ backgroundColor: color }}
      />
      <span className="truncate">{name}</span>
    </span>
  );
}

function projectColorName(color: string): string {
  const names: Record<string, string> = {
    RED: t('Red'),
    BLUE: t('Blue'),
    YELLOW: t('Yellow'),
    PURPLE: t('Purple'),
    GREEN: t('Green'),
    PINK: t('Pink'),
    VIOLET: t('Violet'),
    ORANGE: t('Orange'),
    DARK_GREEN: t('Dark green'),
    CYAN: t('Cyan'),
    LAVENDER: t('Lavender'),
    DEEP_ORANGE: t('Deep orange'),
  };
  return names[color] ?? t('Custom color');
}

const LIST_PREVIEW = 3;
const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
];
