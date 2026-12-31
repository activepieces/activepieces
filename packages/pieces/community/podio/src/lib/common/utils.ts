import type { QueryParams } from '@activepieces/pieces-common';
import type { DynamicPropsValue } from '@activepieces/pieces-framework';
import type { PodioAppField } from './types';

function formatFieldValues({ appFields, formData }: { appFields: PodioAppField[]; formData: DynamicPropsValue }): Record<string, unknown> {

  const fields: Record<string, unknown> = {};

  for (const field of appFields) {
    const fieldKey = `field_${field.field_id}`;
    const fieldValue = formData[fieldKey];

    if (field.type !== 'calculation' && !isEmpty({ value: fieldValue })) {
      const fieldType = field.type;

      switch (fieldType) {
        case 'text':
          fields[field.field_id] = {
            value: fieldValue.toString(),
          };
          break;

        case 'number':
          fields[field.field_id] = {
            value: fieldValue.toString(),
          };
          break;

        case 'money':
          if (typeof fieldValue === 'object' && !isEmpty({ value: fieldValue.value })) {
            fields[field.field_id] = {
              value: fieldValue.value.toString(),
              currency: fieldValue.currency || 'USD',
            };
          }
          break;

        case 'date':
          if (typeof fieldValue === 'object') {
            const dateObj: Record<string, unknown> = {};
            if (fieldValue.start_date) dateObj['start_date'] = fieldValue.start_date;
            if (fieldValue.start_time) dateObj['start_time'] = fieldValue.start_time;
            if (fieldValue.end_date) dateObj['end_date'] = fieldValue.end_date;
            if (fieldValue.end_time) dateObj['end_time'] = fieldValue.end_time;

            if (Object.keys(dateObj).length > 0) {
              fields[field.field_id] = dateObj;
            }
          }
          break;

        case 'contact':
        case 'member':
        case 'app':
        case 'category':
        case 'status':
        case 'image':
        case 'file':
        case 'duration':
        case 'video':
          fields[field.field_id] = {
            value: Number(fieldValue),
          };
          break;

        case 'progress': {
          const progressValue = Number(fieldValue);
          if (progressValue >= 0 && progressValue <= 100) {
            fields[field.field_id] = {
              value: progressValue,
            };
          }
          break;
        }

        case 'email':
        case 'phone':
          if (typeof fieldValue === 'object' && fieldValue.value) {
            fields[field.field_id] = {
              value: fieldValue.value,
              type: fieldValue.type || (fieldType === 'email' ? 'work' : 'mobile'),
            };
          }
          break;

        case 'location':
          fields[field.field_id] = {
            value: fieldValue.toString(),
          };
          break;

        case 'embed':
          if (typeof fieldValue === 'object' && fieldValue.embed) {
            fields[field.field_id] = {
              embed: fieldValue.embed,
              file: fieldValue.file || null,
            };
          } else {
            const embedId = toNumber({ value: fieldValue });
            if (embedId === undefined) {
              throw new Error(`The "${field.config.label}" field needs the ID of a link already added to Podio, not a web address.`);
            }
            fields[field.field_id] = {
              embed: embedId,
              file: null,
            };
          }
          break;

        default:
          fields[field.field_id] = {
            value: fieldValue.toString(),
          };
      }
    }
  }

  return fields;
}

function query({ values }: { values: Record<string, string | number | boolean | undefined | null> }): QueryParams {
  return Object.fromEntries(
    Object.entries(values)
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
      .map(([key, value]) => [key, String(value)]),
  );
}

function body({ values }: { values: Record<string, unknown> }): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
}

function toBool({ value }: { value: string | undefined | null }): boolean | undefined {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return undefined;
}

function parseStructured({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const text = value.trim();
  if (!text.startsWith('[') && !text.startsWith('{')) {
    return value;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    return value;
  }
}

function structuredEntries({ values }: { values: Record<string, unknown> }): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, parseStructured({ value })]));
}

function reminder({ value }: { value: Record<string, unknown> | undefined }): Record<string, unknown> | undefined {
  if (!value) {
    return undefined;
  }
  const remindDelta = toNumber({ value: value['remind_delta'] });
  if (remindDelta === undefined) {
    if (String(value['remind_delta'] ?? '').trim() !== '') {
      throw new Error('Reminder remind_delta must be a number of minutes before the due date.');
    }
    return undefined;
  }
  return { ...value, remind_delta: remindDelta };
}

function recurrence({ value }: { value: Record<string, unknown> | undefined }): Record<string, unknown> | undefined {
  if (!value) {
    return undefined;
  }
  const { config, ...rest } = value;
  const hasConfig = typeof config === 'string' ? config.trim() !== '' : Boolean(config);
  const name = value['name'];
  if (!name) {
    return undefined;
  }
  if ((name === 'weekly' || name === 'monthly') && !hasConfig) {
    throw new Error('Recurrence needs a config when its name is weekly or monthly, such as {"days": ["monday"]} or {"repeat_on": "day_of_month"}.');
  }
  const entries = structuredEntries({ values: hasConfig ? value : rest });
  const step = toNumber({ value: entries['step'] });
  return step === undefined ? entries : { ...entries, step };
}

function dueDate({ value }: { value: string }): string {
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : value;
}

function dueOn({ value }: { value: string }): string {
  const text = value.trim();
  const hasTime = /\d[T ]\d{2}:\d{2}/.test(text);
  const hasZone = /(z|[+-]\d{2}:?\d{2})$/i.test(text);
  const date = new Date(hasTime && !hasZone ? `${text.replace(' ', 'T')}Z` : text);
  return Number.isNaN(date.getTime()) ? value : date.toISOString().slice(0, 19).replace('T', ' ');
}

function usableIds({ values }: { values: unknown[] }): unknown[] {
  return values.filter((value) => toNumber({ value }) !== undefined);
}

function isEmpty({ value }: { value: unknown }): boolean {
  return value === undefined || value === null || value === '';
}

function toNumber({ value }: { value: unknown }): number | undefined {
  if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export const podioUtils = { formatFieldValues, query, body, toBool, parseStructured, structuredEntries, reminder, recurrence, dueDate, dueOn, usableIds };
