import { Property } from '@activepieces/pieces-framework';
import { NinjaPipeAuth, NinjaPipeRecord } from './client';
import { ninjapipeFields } from './fields';
import { ninjapipeProps } from './props';

function contactProps({
  emailRequired,
  emailDescription = 'NinjaPipe allows one contact per email.',
}: {
  emailRequired: boolean;
  emailDescription?: string;
}) {
  return {
    email: emailRequired
      ? Property.ShortText({ displayName: 'Email', description: emailDescription, placeholder: 'jane@example.com', required: true })
      : Property.ShortText({ displayName: 'Email', description: emailDescription, placeholder: 'jane@example.com', required: false }),
    firstName: Property.ShortText({ displayName: 'First Name', placeholder: 'Jane', width: 'half', required: false }),
    lastName: Property.ShortText({ displayName: 'Last Name', placeholder: 'Doe', width: 'half', required: false }),
    phone: Property.ShortText({ displayName: 'Phone', placeholder: '+15550001', required: false }),
    status: Property.ShortText({ displayName: 'Status', placeholder: 'Lead', required: false }),
    companyId: ninjapipeProps.companyOptional({ description: 'Company the contact works for. Type to search.' }),
    owner: ninjapipeProps.member({
      displayName: 'Owner',
      description: emailRequired
        ? 'Who owns the contact. New contacts default to the API key owner.'
        : 'Workspace member who owns the contact.',
    }),
    assignedTo: ninjapipeProps.member({ displayName: 'Assigned To', description: 'Shown as "Assign to" in NinjaPipe.' }),
    customFields: ninjapipeProps.customFields({
      update: false,
      description: 'Find the keys in NinjaPipe settings. If an existing contact is updated, an empty value clears the key.',
    }),
  };
}

function contactBody(p: ContactInput): NinjaPipeRecord {
  return ninjapipeFields.compact({
    first_name: p.firstName,
    last_name: p.lastName,
    email: p.email,
    phone: p.phone,
    status: p.status,
    company_id: p.companyId,
    owner_id: p.owner,
    assigned_to: p.assignedTo,
    fields: ninjapipeFields.readCustomFields(p.customFields),
  });
}

async function contactUpdateBody({
  auth,
  contactPath,
  p,
  clear,
}: {
  auth: NinjaPipeAuth;
  contactPath: string;
  p: ContactInput;
  clear: unknown;
}): Promise<NinjaPipeRecord> {
  const fields = await ninjapipeFields.mergeCustomFields({ auth, path: contactPath, fields: p.customFields, operation: 'read contact' });
  const body = ninjapipeFields.compact({ ...contactBody({ ...p, customFields: undefined }), fields });
  return ninjapipeFields.requireChanges({ body: ninjapipeFields.withClears({ body, clear }), what: 'contact' });
}

const CONTACT_CLEARABLE: Record<string, string> = {
  first_name: 'First Name',
  last_name: 'Last Name',
  phone: 'Phone',
  company_id: 'Company',
  assigned_to: 'Assigned To',
};

const CONTACT_FIELDS: string[] = ['email', 'firstName', 'lastName', 'phone'];
const CONTACT_CRM_FIELDS: string[] = ['status', 'companyId', 'owner', 'assignedTo'];

export const ninjapipeContacts = { contactProps, contactBody, contactUpdateBody, CONTACT_CLEARABLE, CONTACT_FIELDS, CONTACT_CRM_FIELDS };

export type ContactInput = {
  firstName?: unknown;
  lastName?: unknown;
  email?: unknown;
  phone?: unknown;
  status?: unknown;
  companyId?: unknown;
  owner?: unknown;
  assignedTo?: unknown;
  customFields?: unknown;
};
