import { createTrigger, MarkdownVariant, Property, TriggerStrategy } from '@activepieces/pieces-framework';
import { odooAuth } from '../auth';
import { OdooClient } from '../common/client';
import { odooPolling, PollSource } from '../common/polling';
import { odooProps } from '../common/props';
import { odooDomain, odooInput } from '../common/values';

function sourceOf(propsValue: { model: string; domain?: unknown; fields?: unknown[] }): PollSource {
  const domain = odooDomain.parseDomain({ value: propsValue.domain, label: 'Filter' });
  return {
    model: odooInput.toModelName(propsValue.model),
    dateField: 'write_date',
    domain,
    fields: odooInput.toStringList(propsValue.fields),
    context: odooPolling.withArchived({ domain }),
  };
}

export const newOrUpdatedRecordTrigger = createTrigger({
  auth: odooAuth,
  name: 'new_or_updated_record',
  displayName: 'New or Updated Record',
  description: 'Triggers when a record is created or changed in the chosen Odoo model.',
  classification: 'READ',
  aiMetadata: {
    description:
      'Fires once per create or update of a record in the chosen Odoo model (each new write_date emits the record again), optionally limited by an Odoo domain filter. Automatic writes such as computed fields or scheduled actions also count as updates. Archived records are included unless the filter mentions active, so archiving a record fires it. Each poll looks back 5 minutes, so changes saved up to 5 minutes late are still caught. Oldest change first; changes already saved when the trigger was turned on are not replayed. Delivery is exactly once while the 5-minute window holds up to 5,000 separate ID ranges; beyond that, a record whose save commits late, with a timestamp at or before the newest entry it had to forget, can be missed.',
  },
  type: TriggerStrategy.POLLING,
  props: {
    model: odooProps.modelDropdown(),
    filter_help: Property.MarkDown({
      value:
        'Example filter: `[["is_company", "=", true]]`. Automatic updates (computed fields, scheduled actions) count as changes, and archiving a record fires it unless the filter mentions `active`.',
      variant: MarkdownVariant.INFO,
    }),
    domain: Property.Json({
      displayName: 'Filter',
      description: 'Odoo domain the record must match. Empty: every change.',
      required: false,
    }),
    fields: Property.Array({
      displayName: 'Fields',
      description: 'Field names to return. Empty: all except files and images.',
      required: false,
    }),
  },
  sampleData: {
    id: 42,
    display_name: 'Acme Corporation',
    name: 'Acme Corporation',
    create_date: '2026-09-29 10:15:00',
    write_date: '2026-09-29 10:15:00',
  },
  async onEnable(context) {
    await odooPolling.onEnable({
      client: OdooClient.fromAuth({ auth: context.auth.props }),
      source: sourceOf(context.propsValue),
      store: context.store,
      isRepublish: context.isRepublish,
    });
  },
  async onDisable(context) {
    await odooPolling.onDisable({ store: context.store, isRepublish: context.isRepublish });
  },
  async run(context) {
    return odooPolling.run({
      client: OdooClient.fromAuth({ auth: context.auth.props }),
      source: sourceOf(context.propsValue),
      store: context.store,
    });
  },
  async test(context) {
    return odooPolling.test({ client: OdooClient.fromAuth({ auth: context.auth.props }), source: sourceOf(context.propsValue) });
  },
});
