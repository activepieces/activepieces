import { HttpMethod } from '@activepieces/pieces-common';
import {
  createTrigger,
  Property,
  Store,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { trainingtrackerhqAuth } from '../auth';
import { TthqExpiringCertification, tthqRequest } from '../common/client';

const SEEN_IDS_KEY = 'tthq_seen_expiring_ids';
const MAX_STORED_IDS = 1000;

async function fetchExpiring({
  apiKey,
  days,
  includeExpired,
}: {
  apiKey: string;
  days: number;
  includeExpired: boolean;
}): Promise<TthqExpiringCertification[]> {
  const res = await tthqRequest<{ data: TthqExpiringCertification[] }>({
    apiKey,
    method: HttpMethod.GET,
    path: '/records/expiring',
    queryParams: {
      days: String(days),
      includeExpired: includeExpired ? 'true' : 'false',
      limit: '100',
    },
  });
  return Array.isArray(res.data) ? res.data : [];
}

export async function pollExpiringCertifications({
  apiKey,
  days,
  includeExpired,
  store,
}: {
  apiKey: string;
  days: number;
  includeExpired: boolean;
  store: Store;
}): Promise<TthqExpiringCertification[]> {
  const records = await fetchExpiring({ apiKey, days, includeExpired });
  const stored = (await store.get<string[]>(SEEN_IDS_KEY)) ?? [];
  const seen = new Set(stored);

  const fresh = records.filter((item) => !seen.has(item.id));
  const updated = [
    ...fresh.map((item) => item.id),
    ...stored,
  ].slice(0, MAX_STORED_IDS);

  await store.put(SEEN_IDS_KEY, updated);
  return fresh;
}

export const newExpiringCertificationTrigger = createTrigger({
  auth: trainingtrackerhqAuth,
  name: 'new_expiring_certification',
  classification: 'READ',
  displayName: 'New Expiring Certification',
  description:
    'Triggers when an approved employee training record enters your expiry lead-time window.',
  aiMetadata: {
    description:
      'Polls TrainingTrackerHQ for approved employee training records entering the configured expiry lead-time window and emits newly detected records.',
  },
  type: TriggerStrategy.POLLING,
  props: {
    days: Property.Number({
      displayName: 'Lead Time (Days)',
      description:
        'How many days ahead to watch for expiring certifications (1 to 365).',
      required: false,
      defaultValue: 30,
    }),
    includeExpired: Property.Checkbox({
      displayName: 'Include Already Expired',
      description:
        'Enable to also trigger on approved certifications that have already expired.',
      required: false,
      defaultValue: false,
    }),
  },
  sampleData: {
    id: '55555555-5555-4555-8555-000000000001:2026-12-10',
    recordId: '55555555-5555-4555-8555-000000000001',
    employeeId: '22222222-2222-4222-8222-000000000001',
    employeeName: 'Maria Chen',
    employeeEmail: 'maria.chen@northstarsafety.example',
    department: 'Warehouse Operations',
    location: 'Austin Plant',
    trainingItemId: '33333333-3333-4333-8333-000000000001',
    trainingItemName: 'OSHA 10-Hour Safety',
    completedOn: '2025-12-10',
    expiresOn: '2026-12-10',
    certificateId: 'OSHA-2025-1042',
    provider: 'Northstar Safety Academy',
    daysUntilExpiry: 5,
  },
  async onEnable(context) {
    const days = context.propsValue.days ?? 30;
    const includeExpired = Boolean(context.propsValue.includeExpired);
    const initial = await fetchExpiring({
      apiKey: context.auth.secret_text,
      days,
      includeExpired,
    });
    await context.store.put(
      SEEN_IDS_KEY,
      initial.map((item) => item.id).slice(0, MAX_STORED_IDS)
    );
  },
  async onDisable() {
    return;
  },
  async test(context) {
    const days = context.propsValue.days ?? 30;
    const includeExpired = Boolean(context.propsValue.includeExpired);
    const items = await fetchExpiring({
      apiKey: context.auth.secret_text,
      days,
      includeExpired,
    });
    return items.slice(0, 5);
  },
  async run(context) {
    return pollExpiringCertifications({
      apiKey: context.auth.secret_text,
      days: context.propsValue.days ?? 30,
      includeExpired: Boolean(context.propsValue.includeExpired),
      store: context.store,
    });
  },
});
