import { getAccessTokenOrThrow } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { z } from 'zod';
import { clickupAuth } from '../auth';
import { clickupDueDate } from './due-date';
import { clickupCommon, listAccessibleCustomFields } from './index';
import { ClickupWorkspace } from './models';
import { CustomField, RunLookups } from './run-lookups';

function customFieldsProperty() {
  return Property.DynamicProperties({
    auth: clickupAuth,
    displayName: 'Custom Fields',
    required: true,
    refreshers: ['list_id', 'auth'],
    props: async ({ list_id, auth }) => {
      if (!list_id || !auth) {
        return {};
      }
      const { fields } = await listAccessibleCustomFields(
        getAccessTokenOrThrow(auth),
        String(list_id)
      );
      return Object.fromEntries(
        fields.map((field) => [
          field.id,
          Property.ShortText({
            displayName: field.name,
            description: describeField(field),
            required: false,
          }),
        ])
      );
    },
  });
}

async function toRequestEntries({
  lookups,
  listId,
  workspaceId,
  values,
}: {
  lookups: RunLookups;
  listId: unknown;
  workspaceId: unknown;
  values: Record<string, unknown> | null | undefined;
}): Promise<{ id: string; value: unknown }[]> {
  const filled = Object.entries(values ?? {}).filter(
    ([, value]) => !isBlankText(value)
  );
  if (filled.length === 0) {
    return [];
  }
  const fields = await lookups.listFields(String(listId));
  return Promise.all(
    filled.map(async ([id, value]) => ({
      id,
      value: await toClickUpValue({
        lookups,
        workspaceId,
        field: fields.find((field) => field.id === id),
        value,
        includeTime: false,
      }),
    }))
  );
}

async function findField({
  lookups,
  listId,
  taskId,
  fieldId,
}: {
  lookups: RunLookups;
  listId: unknown;
  taskId: unknown;
  fieldId: unknown;
}): Promise<CustomField | undefined> {
  const listFields = isBlank(listId)
    ? []
    : await lookups.listFields(String(listId));
  const listed = listFields.find((field) => field.id === fieldId);
  if (listed) {
    return listed;
  }
  const taskFields = await lookups.taskFields(String(taskId));
  return taskFields.find((field) => field.id === fieldId);
}

async function toClickUpValue({
  lookups,
  workspaceId,
  field,
  value,
  includeTime,
}: {
  lookups: RunLookups;
  workspaceId: unknown;
  field: CustomField | undefined;
  value: unknown;
  includeTime: boolean;
}): Promise<unknown> {
  if (isBlankText(value) && NUMBER_TYPES.includes(field?.type ?? '')) {
    throw new Error(
      `The value for "${field?.name}" is empty, so nothing was changed: ClickUp would save it as 0. Enter a number.`
    );
  }
  if (isBlankText(value) || isOnlyCommas(value)) {
    return value;
  }
  switch (field?.type) {
    case 'drop_down':
      return toDropdownValue({ field, value });
    case 'labels':
      return toLabelIds({ field, value });
    case 'users':
      return toPeopleChange({ lookups, workspaceId, field, value });
    case 'tasks':
    case 'list_relationship':
      return toChange({ value: parseJson(value), toItem: String });
    case 'number':
    case 'currency':
    case 'emoji':
      return toNumber(value);
    case 'checkbox':
      return toBoolean(value);
    case 'date':
      return toTimestamp({ lookups, value, includeTime });
    case 'manual_progress':
      return toProgress(value);
    case 'location':
      return parseJson(value);
    default:
      return value;
  }
}

function describeField(field: CustomField): string {
  const options = optionsOf(field);
  switch (field.type) {
    case 'drop_down':
      return options.length === 0
        ? 'The name, ID or position of an option.'
        : `The name, ID or position of one option: ${listNames(
            options.map((option) => `${option.position} = ${option.name}`)
          )}.`;
    case 'labels':
      return options.length === 0
        ? 'Label names or IDs, separated by commas.'
        : `One or more of these labels, separated by commas: ${listNames(
            options.map((option) => option.name)
          )}.`;
    case 'users':
      return 'Names, emails or user IDs, separated by commas.';
    case 'tasks':
    case 'list_relationship':
      return 'Task IDs, separated by commas.';
    case 'number':
    case 'currency':
    case 'emoji':
      return 'A number, e.g. 42.';
    case 'checkbox':
      return 'Enter true or false.';
    case 'date':
      return 'A date such as 2026-03-10, or Unix milliseconds.';
    case 'manual_progress':
      return 'The current progress as a number.';
    case 'location':
      return 'JSON such as {"location":{"lat":1,"lng":2},"formatted_address":"Main Street"}.';
    default:
      return `Value for ${field.name}.`;
  }
}

function toDropdownValue({
  field,
  value,
}: {
  field: CustomField;
  value: unknown;
}): unknown {
  const options = optionsOf(field);
  if (options.length === 0) {
    return value;
  }
  const text = String(value).trim();
  const byId = options.find(({ id }) => id === text);
  if (byId) {
    return byId.id;
  }
  const byPosition = options.find(({ position }) => String(position) === text);
  const byName = findByName({ field, options, text });
  if (byPosition && byName && byPosition.id !== byName.id) {
    throw new Error(
      `"${text}" is the name of one option of the custom field "${field.name}" and the position of another. Use an ID: ${byName.id} for "${byName.name}", or ${byPosition.id} for "${byPosition.name}".`
    );
  }
  const option = byPosition ?? byName;
  if (!option) {
    throw unknownOption({ field, text, options });
  }
  return option.id;
}

function toLabelIds({
  field,
  value,
}: {
  field: CustomField;
  value: unknown;
}): unknown {
  const options = optionsOf(field);
  const parsed = parseJson(value);
  if (options.length === 0) {
    return parsed;
  }
  const find = (text: string) =>
    options.find(({ id }) => id === text) ?? findByName({ field, options, text });
  const whole = typeof parsed === 'string' ? find(parsed.trim()) : undefined;
  if (whole) {
    return [whole.id];
  }
  return toItems(parsed).map((item) => {
    const text = String(item).trim();
    const option = find(text);
    if (!option) {
      throw unknownOption({ field, text, options });
    }
    return option.id;
  });
}

async function toPeopleChange({
  lookups,
  workspaceId,
  field,
  value,
}: {
  lookups: RunLookups;
  workspaceId: unknown;
  field: CustomField;
  value: unknown;
}): Promise<Change<number>> {
  const change = toChange({
    value: parseJson(value),
    toItem: (item) => String(item).trim(),
  });
  const needsNames = [...change.add, ...change.rem].some(
    (person) => !isDigits(person)
  );
  const members = needsNames
    ? await listMembers({ lookups, workspaceId })
    : [];
  const toId = (person: string): number =>
    isDigits(person) ? Number(person) : findMemberId({ person, members, field });
  return { add: change.add.map(toId), rem: change.rem.map(toId) };
}

function findMemberId({
  person,
  members,
  field,
}: {
  person: string;
  members: ClickupWorkspace['members'];
  field: CustomField;
}): number {
  const wanted = person.toLowerCase();
  const matches = members.filter(
    ({ user }) =>
      user.email?.toLowerCase() === wanted ||
      user.username?.toLowerCase() === wanted
  );
  const ids = [...new Set(matches.map(({ user }) => Number(user.id)))];
  if (ids.length > 1) {
    throw new Error(
      `Several people are called "${person}". Use an email or user ID for the custom field "${field.name}".`
    );
  }
  if (ids.length === 0) {
    const names = members.map(({ user }) => user.username || String(user.id));
    throw new Error(
      `"${person}" is not a member of the workspace. For the custom field "${
        field.name
      }", use one of: ${listNames(names)}.`
    );
  }
  return ids[0];
}

function toChange<T>({
  value,
  toItem,
}: {
  value: unknown;
  toItem: (item: unknown) => T;
}): Change<T> {
  const change = changeSchema.safeParse(value);
  if (change.success) {
    return {
      add: (change.data.add ?? []).map((item) => toItem(item)),
      rem: (change.data.rem ?? []).map((item) => toItem(item)),
    };
  }
  return { add: toItems(value).map((item) => toItem(item)), rem: [] };
}

function toItems(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value.filter((item) => !isBlank(item));
  }
  return String(value)
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

function toNumber(value: unknown): unknown {
  const amount = Number(value);
  return Number.isNaN(amount) ? value : amount;
}

function toBoolean(value: unknown): unknown {
  return clickupCommon.optionalBooleanValue(value) ?? value;
}

function toProgress(value: unknown): unknown {
  const parsed = parseJson(value);
  const current = toNumber(parsed);
  return typeof current === 'number' ? { current } : parsed;
}

async function toTimestamp({
  lookups,
  value,
  includeTime,
}: {
  lookups: RunLookups;
  value: unknown;
  includeTime: boolean;
}): Promise<unknown> {
  const text = String(value).trim();
  if (/^-?\d+$/.test(text)) {
    return Number(text);
  }
  const isDayOnly = /^\d{4}-\d{2}-\d{2}$/.test(text);
  if (!isDayOnly && !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(text)) {
    return value;
  }
  const hasZone = isDayOnly || /(Z|[+-]\d{2}:?\d{2})$/i.test(text);
  const epoch = Date.parse(`${text.replace(' ', 'T')}${hasZone ? '' : 'Z'}`);
  if (Number.isNaN(epoch)) {
    return value;
  }
  const isCalendarDay =
    isDayOnly || (!includeTime && clickupDueDate.isMidnightUtc(epoch));
  if (!isCalendarDay && hasZone) {
    return epoch;
  }
  const userTimezone = await lookups.userTimezone();
  return isCalendarDay
    ? clickupDueDate.middayOf({ epoch, userTimezone })
    : clickupDueDate.localTimeOf({ epoch, userTimezone });
}

function parseJson(value: unknown): unknown {
  if (typeof value !== 'string' || !/^\s*[[{]/.test(value)) {
    return value;
  }
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function optionsOf(field: CustomField): FieldOption[] {
  const parsed = optionsSchema.safeParse(field.type_config?.['options']);
  if (!parsed.success) {
    return [];
  }
  return parsed.data.map((option, index) => ({
    id: option.id,
    name: option.name ?? option.label ?? option.id,
    position: option.orderindex ?? index,
  }));
}

function findByName({
  field,
  options,
  text,
}: {
  field: CustomField;
  options: FieldOption[];
  text: string;
}): FieldOption | undefined {
  const exact = options.filter(({ name }) => name.trim() === text);
  const matches =
    exact.length > 0
      ? exact
      : options.filter(
          ({ name }) => name.trim().toLowerCase() === text.toLowerCase()
        );
  if (matches.length > 1) {
    throw new Error(
      `Several options of the custom field "${
        field.name
      }" are called "${text}". Use one of these IDs: ${listNames(
        matches.map(({ id }) => id)
      )}.`
    );
  }
  return matches[0];
}

function unknownOption({
  field,
  text,
  options,
}: {
  field: CustomField;
  text: string;
  options: FieldOption[];
}): Error {
  return new Error(
    `"${text}" is not an option of the custom field "${
      field.name
    }". Use one of: ${listNames(options.map(({ name }) => name))}.`
  );
}

function listNames(names: string[]): string {
  const shown = names.slice(0, MAX_LISTED_NAMES).join(', ');
  const hidden = names.length - MAX_LISTED_NAMES;
  return hidden > 0 ? `${shown} and ${hidden} more` : shown;
}

async function listMembers({
  lookups,
  workspaceId,
}: {
  lookups: RunLookups;
  workspaceId: unknown;
}): Promise<ClickupWorkspace['members']> {
  const workspaces = await lookups.workspaces();
  return workspaces
    .filter(({ id }) => isBlank(workspaceId) || id === String(workspaceId))
    .flatMap(({ members }) => members);
}

function isBlankText(value: unknown): boolean {
  return isBlank(value) || (typeof value === 'string' && value.trim() === '');
}

function isOnlyCommas(value: unknown): boolean {
  return typeof value === 'string' && /^[\s,]+$/.test(value);
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}

function isDigits(text: string): boolean {
  return /^\d+$/.test(text);
}

const MAX_LISTED_NAMES = 100;
const NUMBER_TYPES = ['number', 'currency', 'emoji', 'manual_progress'];

const optionsSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string().optional(),
    label: z.string().optional(),
    orderindex: z.coerce.number().optional(),
  })
);

const changeSchema = z.object({
  add: z.array(z.unknown()).optional(),
  rem: z.array(z.unknown()).optional(),
});

export const clickupCustomFields = {
  property: customFieldsProperty,
  toRequestEntries,
  findField,
  toClickUpValue,
  isBlankText,
};

type FieldOption = { id: string; name: string; position: number };
type Change<T> = { add: T[]; rem: T[] };
