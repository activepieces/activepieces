import {
  PlatformSettingKey,
  PlatformSettingsUpdate,
  PlatformSettingView,
  SMTP_CONNECTION_SETTING_KEYS,
  SMTP_REQUIRED_CONNECTION_SETTING_KEYS,
} from '@activepieces/shared';

function toFormValues(views: PlatformSettingView[]): SettingsFormValues {
  return Object.fromEntries(
    views.map((view) => [view.key, toFieldValue(view)]),
  );
}

function toFieldValue(view: PlatformSettingView): string | boolean {
  if (view.kind === 'SECRET') {
    return '';
  }
  if (view.kind === 'BOOLEAN') {
    return view.value === true;
  }
  return view.value === null ? '' : String(view.value);
}

function toRawUpdate({
  views,
  values,
  dirtyKeys,
}: ToRawUpdateParams): Record<string, unknown> {
  const entries = dirtyKeys.flatMap((key): [string, unknown][] => {
    const view = views.find((candidate) => candidate.key === key);
    const value = values[key];
    if (view === undefined || value === undefined) {
      return [];
    }
    if (value === null) {
      return [[key, null]];
    }
    if (view.kind === 'SECRET') {
      return value === '' ? [] : [[key, value]];
    }
    if (typeof value === 'boolean') {
      return [[key, value]];
    }
    if (value.trim() === '') {
      return [[key, null]];
    }
    return [[key, view.kind === 'NUMBER' ? Number(value) : value]];
  });
  return Object.fromEntries(entries);
}

function buildUpdate(params: ToRawUpdateParams): BuildUpdateResult {
  const parsed = PlatformSettingsUpdate.partial().safeParse(
    toRawUpdate(params),
  );
  if (parsed.success) {
    return { success: true, update: parsed.data };
  }
  return {
    success: false,
    errors: parsed.error.issues.flatMap((issue) => {
      const key = PlatformSettingKey.safeParse(issue.path[0]);
      return key.success ? [{ key: key.data, message: issue.message }] : [];
    }),
  };
}

function missingConnectionKeys({
  views,
  update,
}: MissingConnectionKeysParams): PlatformSettingKey[] {
  const willBeSaved = (key: PlatformSettingKey): boolean => {
    const updated = update[key];
    if (updated !== undefined) {
      return updated !== null;
    }
    return views.find((view) => view.key === key)?.source === 'SAVED';
  };
  if (!SMTP_CONNECTION_SETTING_KEYS.some(willBeSaved)) {
    return [];
  }
  return SMTP_REQUIRED_CONNECTION_SETTING_KEYS.filter(
    (key) => !willBeSaved(key),
  );
}

export const settingsFormUtils = {
  toFormValues,
  buildUpdate,
  missingConnectionKeys,
};

export type SettingsFormValues = Partial<
  Record<PlatformSettingKey, string | boolean | null>
>;

type ToRawUpdateParams = {
  views: PlatformSettingView[];
  values: SettingsFormValues;
  dirtyKeys: PlatformSettingKey[];
};

type BuildUpdateResult =
  | { success: true; update: Partial<PlatformSettingsUpdate> }
  | { success: false; errors: { key: PlatformSettingKey; message: string }[] };

type MissingConnectionKeysParams = {
  views: PlatformSettingView[];
  update: Partial<PlatformSettingsUpdate>;
};
