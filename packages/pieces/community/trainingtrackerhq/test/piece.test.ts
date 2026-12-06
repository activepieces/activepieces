import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { Store } from '@activepieces/pieces-framework';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { trainingtrackerhq } from '../src/index';
import { pollExpiringCertifications } from '../src/lib/triggers/new-expiring-certification';

describe('TrainingTrackerHQ Piece', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('exposes expected metadata, actions, and trigger', () => {
    expect(trainingtrackerhq.displayName).toBe('TrainingTrackerHQ');
    expect(trainingtrackerhq.authors).toEqual(['aruoyiz']);
    expect(Object.keys(trainingtrackerhq.actions())).toEqual(
      expect.arrayContaining([
        'get_workspace',
        'find_employee',
        'list_expiring_certifications',
        'list_training_programs',
        'log_training_completion',
        'custom_api_call',
      ])
    );
    expect(Object.keys(trainingtrackerhq.triggers())).toEqual([
      'new_expiring_certification',
    ]);
  });

  it('deduplicates expiring certifications across polls', async () => {
    const storeMap = new Map<string, unknown>();
    const store = {
      get: async <T>(key: string) => (storeMap.get(key) as T) ?? null,
      put: async <T>(key: string, value: T) => {
        storeMap.set(key, value);
        return value;
      },
      delete: async (key: string) => {
        storeMap.delete(key);
      },
    } as unknown as Store;

    const sendSpy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: {
        data: [
          {
            id: 'rec-1:2026-12-10',
            recordId: 'rec-1',
            employeeId: 'emp-1',
            employeeName: 'Maria Chen',
            trainingItemId: 'prog-1',
            trainingItemName: 'OSHA 10-Hour Safety',
            completedOn: '2025-12-10',
            expiresOn: '2026-12-10',
            daysUntilExpiry: 5,
          },
        ],
      },
    });

    const first = await pollExpiringCertifications({
      apiKey: 'tthq_live_test',
      days: 30,
      includeExpired: false,
      store,
    });
    expect(first).toHaveLength(1);
    expect(sendSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        method: HttpMethod.GET,
        url: 'https://trainingtrackerhq.com/api/v1/records/expiring',
      })
    );

    const second = await pollExpiringCertifications({
      apiKey: 'tthq_live_test',
      days: 30,
      includeExpired: false,
      store,
    });
    expect(second).toHaveLength(0);
  });
});
