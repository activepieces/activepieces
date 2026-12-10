function resolve(value: string | undefined): SettingsSectionId | null {
  if (!value) {
    return null;
  }
  const key = value.toLowerCase();
  return (
    SETTINGS_SECTION_IDS.find((id) => id === key) ?? LEGACY_ALIASES[key] ?? null
  );
}

function hasGeneralSettings({
  isTeam,
  embeddingEnabled,
  isPlatformAdmin,
}: {
  isTeam: boolean;
  embeddingEnabled: boolean;
  isPlatformAdmin: boolean;
}): boolean {
  return isTeam || (embeddingEnabled && isPlatformAdmin);
}

const LEGACY_ALIASES: Record<string, SettingsSectionId> = {
  team: 'members',
  pieces: 'apps',
  environment: 'git-sync',
};

export const SETTINGS_SECTION_IDS = [
  'general',
  'members',
  'alerts',
  'apps',
  'git-sync',
] as const;

export const settingsSections = { resolve, hasGeneralSettings };

export type SettingsSectionId = (typeof SETTINGS_SECTION_IDS)[number];
