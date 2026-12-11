function resolve(value: string | undefined): SettingsSectionId | null {
  if (!value) {
    return null;
  }
  const key = value.toLowerCase();
  return (
    SETTINGS_SECTION_IDS.find((id) => id === key) ?? LEGACY_ALIASES[key] ?? null
  );
}

function toPage(section: SettingsSectionId): string {
  return section === 'git-sync' ? 'releases' : section;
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
  releases: 'git-sync',
};

export const SETTINGS_SECTION_IDS = [
  'general',
  'members',
  'alerts',
  'apps',
  'git-sync',
  'ai-clients',
] as const;

export const settingsSections = { resolve, toPage, hasGeneralSettings };

export type SettingsSectionId = (typeof SETTINGS_SECTION_IDS)[number];
