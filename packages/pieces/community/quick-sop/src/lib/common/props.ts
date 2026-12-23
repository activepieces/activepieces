import { Property } from '@activepieces/pieces-framework';
import { quickSopAuth } from '../auth';
import { quickSopClient } from './client';

function sopDropdown({ required, displayName }: { required: boolean; displayName: string }) {
  return Property.Dropdown<string, boolean, typeof quickSopAuth>({
    auth: quickSopAuth,
    displayName,
    description: 'Pick a published SOP.',
    required,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return { disabled: true, options: [], placeholder: 'Connect your Quick SOP account first.' };
      }
      const sops = await quickSopClient.listAll<Sop>({ auth, path: '/v1/sops' });
      return {
        disabled: false,
        options: sops.map((s) => ({ label: `${s.title} (v${s.version})`, value: s.id })),
      };
    },
  });
}

function personDropdown({ required, displayName }: { required: boolean; displayName: string }) {
  return Property.Dropdown<string, boolean, typeof quickSopAuth>({
    auth: quickSopAuth,
    displayName,
    description: 'Pick a person in your workspace.',
    required,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return { disabled: true, options: [], placeholder: 'Connect your Quick SOP account first.' };
      }
      const people = await quickSopClient.listAll<Person>({ auth, path: '/v1/people' });
      return {
        disabled: false,
        options: people
          .filter((p) => p.status !== 'left')
          .map((p) => ({ label: p.email ? `${p.name} (${p.email})` : p.name, value: p.id })),
      };
    },
  });
}

function limit() {
  return Property.Number({
    displayName: 'Limit',
    description: 'How many to return (1 to 500).',
    required: false,
    defaultValue: 100,
  });
}

export const quickSopProps = { sopDropdown, personDropdown, limit };
type Sop = { id: string; title: string; version: string };
type Person = { id: string; name: string; email: string | null; status: string };
