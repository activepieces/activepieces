import { describe, it, expect, vi, beforeEach } from 'vitest';
import { httpClient } from '@activepieces/pieces-common';
import { moduleFields } from '../src/lib/common/module-fields';
import {
  contactsDropdown,
  loadRecordForEdit,
  multiContactsDropdown,
  recordToUpdateDropdown,
  SubPipelineorStageDropdown,
} from '../src/lib/common/props';
import { createEvent } from '../src/lib/actions/create-event';
import { createPipelineRecord } from '../src/lib/actions/create-pipeline-record';
import { createTask } from '../src/lib/actions/create-task';
import { updateCompany } from '../src/lib/actions/update-company';
import { updateContact } from '../src/lib/actions/update-contact';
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
    for (const selected of ['', undefined, JSON.stringify({ Last_Name: 'X' })]) {
      await expect(loadRecordForEdit({ auth, module: 'Contacts', selected })).rejects.toThrow(
        'Pick a record from the list or map its ID',
      );
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it('throws when the record cannot be read', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new Error('rate limited'));
    await expect(
      loadRecordForEdit({ auth, module: 'Contacts', selected: JSON.stringify({ id: '1' }) }),
    ).rejects.toThrow('rate limited');
  });

  it.each(['4150868000000224005', '{{step_1.id}}'])('loads nothing and makes no request for %s', async (selected) => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    await expect(loadRecordForEdit({ auth, module: 'Contacts', selected })).resolves.toEqual({});
    expect(spy).not.toHaveBeenCalled();
  });

  it('lets the picked snapshot win over the live record', async () => {
    mockBody({ data: [{ id: '1', Title: 'Changed in Bigin', Extra: 'live' }] });
    await expect(
      loadRecordForEdit({ auth, module: 'Contacts', selected: JSON.stringify({ id: '1', Title: 'At setup' }) }),
    ).resolves.toEqual({ id: '1', Title: 'At setup', Extra: 'live' });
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
          pipelineDetails: { Deal_Name: 'Website' },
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
        propsValue: { companyId: JSON.stringify({ id: '4' }), companyDetails: { Tag: [], Phone: '1' }, tag: [] },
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
          eventFields: { Event_Title: 'Renamed' },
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

describe('only changed fields are sent', () => {
  it('pipeline record sends the edited amount and the picked stage', async () => {
    const spy = mockWrite();
    const snapshot = {
      id: '9',
      Deal_Name: 'Website',
      Amount: 100,
      Description: null,
      Closing_Date: '2026-11-10',
      Stage: 'Qualification',
    };
    await runWith({
      fn: updatePipelineRecord.run,
      context: {
        auth,
        propsValue: {
          pipelineRecordId: JSON.stringify(snapshot),
          pipelineDetails: { Deal_Name: 'Website', Amount: 250, Closing_Date: '2026-11-10T00:00:00.000Z' },
          stage: 'Won',
        },
      },
    });
    expect(spy.mock.calls[0][0].body.data[0]).toEqual({ id: '9', Amount: 250, Stage: 'Won' });
  });

  it('task sends the edited status only', async () => {
    const spy = mockWrite();
    await runWith({
      fn: updateTask.run,
      context: {
        auth,
        propsValue: {
          taskId: JSON.stringify({ id: '5', Subject: 'S', Due_Date: '2026-11-12', Description: 'a\r\nb', Status: 'Deferred' }),
          taskDetails: { Subject: 'S ', Due_Date: '2026-11-12', Description: 'a\nb', Status: 'Completed' },
        },
      },
    });
    expect(spy.mock.calls[0][0].body.data[0]).toEqual({ id: '5', Status: 'Completed' });
  });

  it('company sends the edited phone only', async () => {
    const spy = mockWrite();
    await runWith({
      fn: updateCompany.run,
      context: {
        auth,
        propsValue: {
          companyId: JSON.stringify({ id: '4', Account_Name: 'Acme', Phone: '1', Owner: { id: '7', name: 'Jane' } }),
          companyDetails: { Account_Name: 'Acme', Phone: '2', Owner: '7' },
          tag: [],
        },
      },
    });
    expect(spy.mock.calls[0][0].body.data[0]).toEqual({ id: '4', Phone: '2' });
  });

  it('contact keeps unchanged owner and company lookups out', async () => {
    const spy = mockWrite();
    await runWith({
      fn: updateContact.run,
      context: {
        auth,
        propsValue: {
          contactId: JSON.stringify({
            id: '8',
            Last_Name: 'Doe',
            Owner: { id: '7', name: 'Jane' },
            Account_Name: { id: '3', name: 'Acme' },
          }),
          contactDetails: { Last_Name: 'Roe', Owner: '7', Account_Name: '3' },
        },
      },
    });
    expect(spy.mock.calls[0][0].body.data[0]).toEqual({ id: '8', Last_Name: 'Roe' });
  });

  it('event compares instants and participants, and sends a changed time with an offset', async () => {
    const spy = mockWrite();
    const participants = [{ type: 'email', participant: 'a@b.co', name: 'A', status: 'accepted' }];
    await runWith({
      fn: updateEvent.run,
      context: {
        auth,
        propsValue: {
          eventId: JSON.stringify({
            id: '3',
            Event_Title: 'Kickoff',
            Start_DateTime: '2026-11-02T12:00:00+03:00',
            End_DateTime: '2026-11-02T13:00:00+03:00',
            Participants: participants,
          }),
          eventFields: {
            Event_Title: 'Kickoff',
            Start_DateTime: '2026-11-02T09:00:00.000Z',
            End_DateTime: '2026-11-02T11:00:00.000Z',
            Participants: participants,
          },
        },
      },
    });
    expect(spy.mock.calls[0][0].body.data[0]).toEqual({ id: '3', End_DateTime: '2026-11-02T11:00:00+00:00' });
  });

  it('leaves unticked boxes alone unless the record had them ticked, and sends unknown custom fields', async () => {
    const spy = mockWrite();
    await runWith({
      fn: updateContact.run,
      context: {
        auth,
        propsValue: {
          contactId: JSON.stringify({ id: '8', Email_Opt_Out: false, Flag: true }),
          contactDetails: { Email_Opt_Out: false, Unknown_Box: false, Flag: false, Custom_Field: 'x', Custom_At: '2026-11-02T09:00:00.000Z' },
        },
      },
    });
    expect(spy.mock.calls[0][0].body.data[0]).toEqual({
      id: '8',
      Flag: false,
      Custom_Field: 'x',
      Custom_At: '2026-11-02T09:00:00+00:00',
    });
  });

  it('throws without a request when nothing changed', async () => {
    const spy = mockWrite();
    await expect(
      runWith({
        fn: updateCompany.run,
        context: {
          auth,
          propsValue: { companyId: JSON.stringify({ id: '4', Phone: '1' }), companyDetails: { Phone: '1' }, tag: [] },
        },
      }),
    ).rejects.toThrow('Nothing to update. Change at least one field.');
    expect(spy).not.toHaveBeenCalled();
  });

  it('writes once when only secondary contacts are picked', async () => {
    const spy = mockWrite();
    const result = await runWith({
      fn: updatePipelineRecord.run,
      context: {
        auth,
        propsValue: { pipelineRecordId: JSON.stringify({ id: '9' }), pipelineDetails: {}, secondaryContacts: ['2'] },
      },
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].body.data[0]).toEqual({ id: '9', Secondary_Contacts: [{ id: '2' }] });
    expect(result).toMatchObject({ pipelineRecord: { status: 'success' } });
  });

  it('keeps a mapped 19-digit ID exactly', async () => {
    const spy = mockWrite();
    await runWith({
      fn: updateCompany.run,
      context: { auth, propsValue: { companyId: '4150868000000224005', companyDetails: { Phone: '2' } } },
    });
    expect(spy.mock.calls[0][0].body.data[0]).toEqual({ id: '4150868000000224005', Phone: '2' });
  });
});

describe('record picker', () => {
  const picker = recordToUpdateDropdown({
    displayName: 'Contact',
    module: 'Contacts',
    fields: 'Last_Name,Title',
    toLabel: (record) => String(record['Last_Name']),
    emptyMessage: 'none',
  });

  it('requests at most 50 fields, custom ones included', async () => {
    const editable = { view_type: { edit: true }, data_type: 'text' };
    const spy = vi
      .spyOn(httpClient, 'sendRequest')
      .mockResolvedValueOnce({
        status: 200,
        headers: {},
        body: {
          fields: [
            ...Array.from({ length: 60 }, (_, i) => ({ ...editable, api_name: `Field_${i}` })),
            { ...editable, api_name: 'Custom_Box', data_type: 'boolean' },
          ],
        },
      })
      .mockResolvedValueOnce({ status: 200, headers: {}, body: { data: [{ id: '1', Last_Name: 'Doe' }] } });
    await readOptions(picker);
    const requested = new URL(spy.mock.calls[1][0].url).searchParams.get('fields')?.split(',') ?? [];
    expect(requested).toHaveLength(50);
    expect(requested.slice(0, 3)).toEqual(['Last_Name', 'Title', 'Custom_Box']);
  });

  it('shows the vendor reason when loading fails', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new Error('rate limited'));
    await expect(readOptions(picker)).resolves.toMatchObject({ placeholder: 'Failed to load records: rate limited' });
  });

  it('says when a list is cut at 1,000', async () => {
    mockBody({ data: [{ id: '1', Last_Name: 'Doe' }], info: { more_records: true } });
    await expect(readOptions(contactsDropdown())).resolves.toMatchObject({
      placeholder: 'First 1,000 shown. Map an ID for others',
    });
    await expect(readOptions(multiContactsDropdown)).resolves.toMatchObject({ placeholder: 'First 1,000 shown' });
  });
});

describe('recurrence and reminders', () => {
  it.each([
    [1, false],
    ['1', false],
    [5, true],
  ])('with Repeat Until, count %j is sent: %s', async (count, sent) => {
    const spy = mockWrite();
    await runWith({
      fn: createTask.run,
      context: {
        auth,
        propsValue: {
          subject: 'S',
          dueDate: '2026-11-12',
          enableRecurring: true,
          recurringInfo: { freq: 'DAILY', interval: 1, count, until: '2026-12-31' },
        },
      },
    });
    expect(spy.mock.calls[0][0].body.data[0].Recurring_Activity.RRULE.includes('COUNT=')).toBe(sent);
  });

  it.each([
    ['create', createTask.run, { subject: 'S' }],
    ['update', updateTask.run, { taskId: '5', taskDetails: {} }],
  ])('%s task rejects a reminder without a trigger', async (_, fn, propsValue) => {
    const spy = mockWrite();
    await expect(
      runWith({ fn, context: { auth, propsValue: { ...propsValue, enableReminder: true, reminderInfo: {} } } }),
    ).rejects.toThrow('Pick When to Remind and fill in its date, or turn the reminder off');
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('create pipeline record additional fields', () => {
  it('offers Amount for steps saved with it', async () => {
    mockBody({ fields: [{ api_name: 'Amount', data_type: 'currency', view_type: { create: true } }] });
    const prop = createPipelineRecord.props.additionalFields;
    const props: unknown = await Reflect.apply(prop.props, undefined, [{ auth }, {}]);
    expect(props).toMatchObject({ Amount: { description: 'Replaces the Amount under Deal' } });
  });
});

function mockBody(body: Record<string, unknown>) {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body });
}

function readOptions(dropdown: { options: unknown }): Promise<unknown> {
  return runWith({ fn: dropdown.options, context: { auth } });
}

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
