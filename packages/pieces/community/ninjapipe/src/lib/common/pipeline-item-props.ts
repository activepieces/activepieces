import { Property } from '@activepieces/pieces-framework';
import { NinjaPipeRecord } from './client';
import { ninjapipeFields } from './fields';
import { ninjapipeProps } from './props';

function itemProps() {
  return {
    description: Property.LongText({ displayName: 'Description', required: false }),
    value: Property.Number({ displayName: 'Value', width: 'half', required: false }),
    priority: ninjapipeProps.staticDropdown({ displayName: 'Priority', values: ITEM_PRIORITIES, labels: ITEM_PRIORITY_LABELS, width: 'half' }),
    tags: Property.Array({ displayName: 'Tags', required: false }),
    assignedTo: ninjapipeProps.member({ displayName: 'Assigned To', description: 'Workspace member responsible for the item.' }),
    dueDate: Property.DateTime({ displayName: 'Due Date', description: 'Only the date is used, in UTC.', placeholder: '2026-12-31', required: false }),
    email: Property.ShortText({ displayName: 'Email', placeholder: 'jane@example.com', required: false }),
    phone: Property.ShortText({ displayName: 'Phone', placeholder: '+15550001', required: false }),
    company: Property.ShortText({ displayName: 'Company', description: 'Company name shown on the card.', placeholder: 'Acme', required: false }),
  };
}

function itemBody(p: ItemInput): NinjaPipeRecord {
  return ninjapipeFields.compact({
    title: p.title,
    stage_id: p.stageId,
    description: p.description,
    value: ninjapipeFields.toNumber({ value: p.value, field: 'Value' }),
    priority: p.priority,
    assigned_to: p.assignedTo,
    due_date: ninjapipeFields.toDateOnly({ value: p.dueDate, field: 'Due Date' }),
    email: p.email,
    phone: p.phone,
    company: p.company,
    tags: ninjapipeFields.toStringList(p.tags),
  });
}

const ITEM_PRIORITIES = ['low', 'medium', 'high'];
const ITEM_PRIORITY_LABELS: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High' };
const ITEM_CLEARABLE: Record<string, string> = {
  description: 'Description',
  assigned_to: 'Assigned To',
  due_date: 'Due Date',
  email: 'Email',
  phone: 'Phone',
  company: 'Company',
};

const ITEM_DETAIL_FIELDS: string[] = ['description', 'value', 'priority', 'tags'];
const ITEM_ASSIGNMENT_FIELDS: string[] = ['assignedTo', 'dueDate'];
const ITEM_CONTACT_FIELDS: string[] = ['email', 'phone', 'company'];

export const ninjapipeItems = { itemProps, itemBody, ITEM_PRIORITIES, ITEM_CLEARABLE, ITEM_DETAIL_FIELDS, ITEM_ASSIGNMENT_FIELDS, ITEM_CONTACT_FIELDS };

export type ItemInput = {
  title?: unknown;
  stageId?: unknown;
  description?: unknown;
  value?: unknown;
  priority?: unknown;
  assignedTo?: unknown;
  dueDate?: unknown;
  email?: unknown;
  phone?: unknown;
  company?: unknown;
  tags?: unknown;
};
