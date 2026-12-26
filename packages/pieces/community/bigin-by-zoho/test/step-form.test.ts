import { describe, it, expect, vi, beforeEach } from 'vitest';
import { httpClient } from '@activepieces/pieces-common';
import { moduleFields } from '../src/lib/common/module-fields';
import { loadRecordForEdit, SubPipelineorStageDropdown } from '../src/lib/common/props';
import { createEvent } from '../src/lib/actions/create-event';
import { createTask } from '../src/lib/actions/create-task';
import { updateCompany } from '../src/lib/actions/update-company';
import { updateEvent } from '../src/lib/actions/update-event';
import { updatePipelineRecord } from '../src/lib/actions/update-pipeline-record';
import { updateTask } from '../src/lib/actions/update-task';

const auth = {
  access_token: 'tok',
  data: { api_domain: 'https://www.zohoapis.eu' },
  props: { domain: 'https://accounts.zoho.com' },
};

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('moduleFields.build', () => {
  const editable = { view_type: { edit: true }, data_type: 'text' };
  const response = {
    fields: [
      { ...editable, api_name: 'Locked', read_only: true },
      { ...editable, api_name: 'Field_Locked', field_read_only: true },
      { ...editable, api_name: 'Hidden', view_type: { edit: false } },
      { ...editable, api_name: 'Tag' },
      { ...editable, api_name: 'id' },
      { ...editable, api_name: 'Skipped' },
      { ...editable, api_name: 'Owner', data_type: 'ownerlookup' },
      { ...editable, api_name: 'Active', data_type: 'boolean', tooltip: { name: 'help', value: 'Is it active' } },
      { ...editable, api_name: 'Renewal', data_type: 'date', display_label: 'Renewal Date' },
    ],
  };
  const props = moduleFields.build({
    response,
    record: { Owner: { id: '7', name: 'Jane' }, Active: true },
    skip: ['Skipped'],
    choices: { Owner: { displayName: 'Owner', options: [{ label: 'Jane', value: '7' }] } },
  });

  it('skips read-only, non-edit, Tag, id and skipped fields', () => {
    expect(Object.keys(props)).toEqual(['Owner', 'Active', 'Renewal']);
  });

  it('turns a lookup choice into a dropdown defaulting to the record id', () => {
    expect(props['Owner']).toMatchObject({ displayName: 'Owner', defaultValue: '7', required: false });
  });

  it('prefills a checkbox from the record and reads an object tooltip', () => {
    expect(props['Active']).toMatchObject({ defaultValue: true, description: 'Is it active' });
  });

  it('gives date fields a format hint', () => {
    expect(props['Renewal']).toMatchObject({ displayName: 'Renewal Date', description: 'Format: YYYY-MM-DD' });
  });
});

describe('loadRecordForEdit', () => {
  it('throws when the picker value has no record id', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    await expect(loadRecordForEdit({ auth, module: 'Contacts', selected: 'not json' })).rejects.toThrow(
      'Pick a record from the list to load its fields',
    );
    expect(spy).not.toHaveBeenCalled();
  });

  it('throws when the record cannot be read', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new Error('rate limited'));
    await expect(
      loadRecordForEdit({ auth, module: 'Contacts', selected: JSON.stringify({ id: '1' }) }),
    ).rejects.toThrow('rate limited');
  });
});

describe('SubPipelineorStageDropdown', () => {
  it('finds a field by its label when the API name differs', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: {
        layouts: [
          {
            id: 'L1',
            sections: [
              {
                fields: [
                  {
                    api_name: 'Something_Else',
                    field_label: 'Sub Pipeline',
                    pick_list_values: [{ display_value: 'Sales', actual_value: 'sales' }],
                  },
                ],
              },
            ],
          },
        ],
      },
    });
    const dropdown = SubPipelineorStageDropdown({
      displayName: 'Sub-Pipeline',
      description: 'd',
      fieldLabel: 'Sub Pipeline',
      required: false,
    });
    const state: unknown = await Reflect.apply(dropdown.options, undefined, [
      { auth, pipeline: JSON.stringify({ id: 'L1' }) },
      {},
    ]);
    expect(state).toMatchObject({ options: [{ label: 'Sales', value: 'sales' }] });
  });
});

describe('update task', () => {
  it('sends the edited fields under their API names', async () => {
    const spy = mockWrite();
    await runWith({
      fn: updateTask.run,
      context: {
        auth,
        propsValue: {
          taskId: JSON.stringify({ id: '5' }),
          taskDetails: {
            Subject: 'New subject',
            Status: 'Completed',
            Due_Date: '2026-11-10T00:00:00.000Z',
            Custom_Field: 'x',
          },
          owner: '7',
          tag: ['vip'],
          relatedModule: 'Contacts',
          relatedTo: {},
        },
      },
    });
    const sent = spy.mock.calls[0][0].body.data[0];
    expect(sent).toMatchObject({
      id: '5',
      Subject: 'New subject',
      Status: 'Completed',
      Due_Date: '2026-11-10',
      Custom_Field: 'x',
      Owner: { id: '7' },
      Tag: [{ name: 'vip' }],
    });
    expect(sent).not.toHaveProperty('Related_To');
  });

  it('repeats from the selected due date and sends Repeat Until as a plain date', async () => {
    const spy = mockWrite();
    await runWith({
      fn: updateTask.run,
      context: {
        auth,
        propsValue: {
          taskId: JSON.stringify({ id: '5', Due_Date: '2026-11-12' }),
          taskDetails: {},
          enableRecurring: true,
          recurringInfo: { freq: 'DAILY', interval: 1, count: 2, until: '2026-12-31T00:00:00.000Z' },
        },
      },
    });
    const rule = spy.mock.calls[0][0].body.data[0].Recurring_Activity.RRULE;
    expect(rule).toContain('DTSTART=2026-11-12');
    expect(rule).toContain('UNTIL=2026-12-31;');
  });
});

describe('update pipeline record', () => {
  it('sends the edited fields under their API names', async () => {
    const spy = mockWrite();
    await runWith({
      fn: updatePipelineRecord.run,
      context: {
        auth,
        propsValue: {
          pipelineRecordId: JSON.stringify({ id: '9' }),
          pipelineDetails: { Deal_Name: 'Website', Amount: 100, Closing_Date: '2026-11-10' },
          subPipeline: 'Standard',
          owner: '7',
        },
      },
    });
    const sent = spy.mock.calls[0][0].body.data[0];
    expect(sent).toMatchObject({
      id: '9',
      Deal_Name: 'Website',
      Amount: 100,
      Closing_Date: '2026-11-10',
      Sub_Pipeline: 'Standard',
      Owner: { id: '7' },
    });
    expect(sent).not.toHaveProperty('Sub Pipeline');
  });

  it('sends no tags or products for empty lists', async () => {
    const spy = mockWrite();
    await runWith({
      fn: updatePipelineRecord.run,
      context: {
        auth,
        propsValue: {
          pipelineRecordId: JSON.stringify({ id: '9' }),
          pipelineDetails: {},
          tag: [],
          associatedProducts: [],
        },
      },
    });
    const sent = spy.mock.calls[0][0].body.data[0];
    expect(sent).not.toHaveProperty('Tag');
    expect(sent).not.toHaveProperty('Associated_Products');
  });
});

describe('update company', () => {
  it('sends no tags for empty lists', async () => {
    const spy = mockWrite();
    await runWith({
      fn: updateCompany.run,
      context: {
        auth,
        propsValue: { companyId: JSON.stringify({ id: '4' }), companyDetails: { Tag: [] }, tag: [] },
      },
    });
    expect(spy.mock.calls[0][0].body.data[0]).not.toHaveProperty('Tag');
  });
});

describe('update event', () => {
  it('sends no reminder for an empty reminder list', async () => {
    const spy = mockWrite();
    await runWith({
      fn: updateEvent.run,
      context: {
        auth,
        propsValue: {
          eventId: JSON.stringify({ id: '3' }),
          eventFields: {},
          enableReminder: true,
          reminderInfo: { reminderList: [] },
        },
      },
    });
    expect(spy.mock.calls[0][0].body.data[0]).not.toHaveProperty('Remind_At');
  });
});

describe('create task and event', () => {
  const event = {
    eventTitle: 'Kickoff',
    startDateTime: '2026-11-02T09:00:00Z',
    endDateTime: '2026-11-02T10:00:00Z',
  };

  it('create task sends no related record when none is picked', async () => {
    const spy = mockWrite();
    await runWith({
      fn: createTask.run,
      context: { auth, propsValue: { subject: 'S', relatedModule: 'Contacts', relatedTo: {} } },
    });
    expect(spy.mock.calls[0][0].body.data[0]).not.toHaveProperty('Related_To');
  });

  it('create event accepts a reminder turned on with no rows', async () => {
    const spy = mockWrite();
    await runWith({
      fn: createEvent.run,
      context: {
        auth,
        propsValue: { ...event, enableReminder: true, reminderInfo: {}, relatedModule: 'Contacts', relatedTo: {} },
      },
    });
    const sent = spy.mock.calls[0][0].body.data[0];
    expect(sent).not.toHaveProperty('Remind_At');
    expect(sent).not.toHaveProperty('Related_To');
  });

  it.each([null, ''])('create event ignores a cleared day of the month (%j)', async (bymonthday) => {
    const spy = mockWrite();
    await runWith({
      fn: createEvent.run,
      context: {
        auth,
        propsValue: {
          ...event,
          enableRecurring: true,
          recurringInfo: { freq: 'MONTHLY', interval: 1, count: 1, bymonthday },
        },
      },
    });
    expect(spy.mock.calls[0][0].body.data[0].Recurring_Activity.RRULE).not.toContain('BYMONTHDAY');
  });
});

function mockWrite() {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
    status: 200,
    headers: {},
    body: { data: [{ status: 'success', details: { id: '1' } }] },
  });
}

function runWith({ fn, context }: { fn: unknown; context: Record<string, unknown> }): Promise<unknown> {
  if (typeof fn !== 'function') {
    throw new Error('not callable');
  }
  return Promise.resolve(Reflect.apply(fn, undefined, [context]));
}
