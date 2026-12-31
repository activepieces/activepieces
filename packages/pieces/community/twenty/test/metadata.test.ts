import { afterEach, describe, expect, it, vi } from 'vitest';
import { twentyApi } from '../src/lib/common/api';
import { twentyMetadataUtils } from '../src/lib/common/metadata';

const auth = {
  type: 'CUSTOM_AUTH',
  props: { base_url: 'https://crm.test', api_key: 'key' },
} as Parameters<typeof twentyMetadataUtils.objectOptions>[0]['auth'];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('system options', () => {
  it.each([
    [false, ['companies']],
    [true, ['companies', 'workspaceMembers']],
  ])('lists objects with showSystem %s', async (showSystem, expected) => {
    vi.spyOn(twentyApi, 'listAllObjects').mockResolvedValue([
      { id: '1', namePlural: 'companies', nameSingular: 'company', isActive: true, isSystem: false },
      { id: '2', namePlural: 'workspaceMembers', nameSingular: 'workspaceMember', isActive: true, isSystem: true },
      { id: '3', namePlural: 'oldThings', nameSingular: 'oldThing', isActive: false, isSystem: true },
    ]);

    const options = await twentyMetadataUtils.objectOptions({ auth, showSystem });

    expect(options.map(({ value }) => value.namePlural)).toEqual(expected);
  });

  it.each([
    [false, ['name', 'createdAt']],
    [true, ['name', 'createdAt', 'userEmail']],
  ])('lists filter fields with showSystem %s', async (showSystem, expected) => {
    vi.spyOn(twentyApi, 'getObjectFields').mockResolvedValue([
      { id: '1', name: 'name', type: 'TEXT', isActive: true, isSystem: false },
      { id: '2', name: 'createdAt', type: 'DATE_TIME', isActive: true, isSystem: true },
      { id: '3', name: 'userEmail', type: 'TEXT', isActive: true, isSystem: true },
      { id: '4', name: 'searchVector', type: 'TS_VECTOR', isActive: true, isSystem: true },
    ]);

    const options = await twentyMetadataUtils.fieldOptions({
      auth,
      objectId: '1',
      purpose: 'filter',
      showSystem,
    });

    expect(options.map(({ value }) => value.key)).toEqual(expected);
  });
});
