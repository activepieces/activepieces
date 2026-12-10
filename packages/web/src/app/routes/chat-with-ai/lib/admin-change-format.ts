import {
  AdminChangeSummary,
  AdminChangeText,
  isObject,
  parseToJsonIfPossible,
} from '@activepieces/core-utils';
import { t } from 'i18next';

import { AnyToolPart } from '@/features/chat/lib/chat-types';

function text(value: AdminChangeText): string {
  const params = Object.fromEntries(
    Object.entries(value.params ?? {}).map(([name, param]) => [
      name,
      typeof param === 'object' ? translateServerKey(param.key) : param,
    ]),
  );
  return translateServerKey(value.key, params);
}

function translateServerKey(
  key: string,
  params?: Record<string, unknown>,
): string {
  const translate = t as unknown as (
    key: string,
    params?: Record<string, unknown>,
  ) => string;
  return translate(key, params);
}

function summaryOf(part: AnyToolPart): AdminChangeSummary | null {
  const output =
    typeof part.output === 'string'
      ? parseToJsonIfPossible(part.output)
      : part.output;
  const meta = isObject(output) ? output['_meta'] : undefined;
  if (!isObject(meta)) return null;
  const parsed = AdminChangeSummary.safeParse(meta['adminChange']);
  return parsed.success ? parsed.data : null;
}

function colorName(hex: string): string {
  const rgb = hexToRgb(hex);
  if (rgb === null) return t('Custom color');
  const { hue, saturation, lightness } = toHsl(rgb);
  if (lightness > 0.94) return t('White');
  if (lightness < 0.08) return t('Black');
  if (saturation < 0.12) return t('Gray');
  const base = baseName({ hue, saturation, lightness });
  if (lightness >= 0.75) return t('Light {color}', { color: base });
  if (lightness < 0.4) return t('Dark {color}', { color: base });
  return `${base.charAt(0).toLocaleUpperCase()}${base.slice(1)}`;
}

function baseName({
  hue,
  saturation,
  lightness,
}: {
  hue: number;
  saturation: number;
  lightness: number;
}): string {
  if (hue >= 15 && hue < 45 && lightness < 0.4 && saturation < 0.7) {
    return t('brown');
  }
  const found = HUES.find(([upTo]) => hue < upTo);
  return found ? found[1]() : t('red');
}

function hexToRgb(hex: string): [number, number, number] | null {
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(hex);
  const full = short
    ? `${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`
    : /^#([0-9a-f]{6})$/i.exec(hex)?.[1];
  if (!full) return null;
  const value = parseInt(full, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function toHsl([r, g, b]: [number, number, number]) {
  const [red, green, blue] = [r / 255, g / 255, b / 255];
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  const delta = max - min;
  if (delta === 0) return { hue: 0, saturation: 0, lightness };
  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  const sector =
    max === red
      ? ((green - blue) / delta + 6) % 6
      : max === green
      ? (blue - red) / delta + 2
      : (red - green) / delta + 4;
  return { hue: sector * 60, saturation, lightness };
}

const HUES: Array<[number, () => string]> = [
  [15, () => t('red')],
  [45, () => t('orange')],
  [70, () => t('yellow')],
  [160, () => t('green')],
  [195, () => t('teal')],
  [235, () => t('blue')],
  [255, () => t('indigo')],
  [310, () => t('purple')],
  [345, () => t('pink')],
  [361, () => t('red')],
];

function skipped(summary: AdminChangeSummary): string {
  return t('Skipped: {name}', { name: text(summary.headline) });
}

export const adminChangeFormat = { text, summaryOf, colorName, skipped };
