import { assertWriteSucceeded } from '../common/request';
import { biginOutputSchemas } from '../common/output-schemas';
import { createAction, Property } from '@activepieces/pieces-framework';
import { biginAuth } from '../auth';
import { contactsDropdown, relatedRecordDropdown, tagsDropdown, usersDropdown } from '../common/props';
import { activityProps } from '../common/activity-props';
import { biginApiService } from '../common/request';
import { formatCallDuration, formatDateTimeKeepOffset, formatDateTime } from '../common/helpers';

export const createCall = createAction({
  auth: biginAuth,
  name: 'createCall',
  classification: 'WRITE',
  displayName: 'Create Call',
  description: 'Logs a finished call in Bigin',
  audience: 'human',
  outputSchema: biginOutputSchemas.legacyAckWithMessage,
  propertyGroups: [
    { key: 'call', display: 'section', label: 'Call', icon: 'text', props: ['callStartTime', 'callDuration', 'callType', 'subject', 'dialledNumber'] },
    { key: 'people', display: 'section', label: 'People', icon: 'users', props: ['contactName', 'owner'] },
    { key: 'related', display: 'section', label: 'Related Record', icon: 'file', props: ['relatedModule', 'relatedTo'] },
    { key: 'notes', display: 'section', label: 'Notes', icon: 'type', props: ['callAgenda', 'description', 'tag'] },
  ],
  aiMetadata: { description: 'Logs a call in Bigin CRM with a required start time, duration in minutes, and type (Outbound, Inbound, or Missed), plus optional subject, description, agenda, reminder, dialed number, owner, contact, and a related Pipeline or Company record. Use to record a completed phone interaction; the start time must be in the past. Not idempotent: each call creates a new call log entry.', idempotent: false },
  props: {
    callStartTime: Property.DateTime({
      displayName: 'Call Start Time',
      description: 'Must be in the past, because this logs a finished call',
      required: true,
    }),
    callDuration: Property.Number({
      displayName: 'Call Duration',
      description: 'Length of the call in minutes',
      required: true,
    }),
    callType: Property.StaticDropdown({
      displayName: 'Call Type',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Outbound', value: 'Outbound', description: 'You called' },
          { label: 'Inbound', value: 'Inbound', description: 'They called' },
          { label: 'Missed', value: 'Missed', description: 'Not answered' },
        ],
      },
    }),
    owner: usersDropdown(),
    contactName: contactsDropdown(),
    subject: Property.ShortText({
      displayName: 'Subject',
      placeholder: 'Demo call',
      required: false,
    }),
    description: Property.LongText({
      displayName: 'Description',
      required: false,
    }),
    callAgenda: Property.LongText({
      displayName: 'Call Agenda',
      description: 'What the call was meant to cover',
      required: false,
    }),
    reminder: Property.DateTime({
      displayName: 'Reminder',
      required: false,
      advanced: true,
    }),
    dialledNumber: Property.ShortText({
      displayName: 'Dialed Number',
      placeholder: '+1 555 0100',
      required: false,
    }),
    relatedModule: activityProps.relatedModule({ includeContacts: false, defaultValue: 'Pipelines' }),
    relatedTo: relatedRecordDropdown(),
    tag: tagsDropdown({ module: 'Calls' }),
  },
  async run({ auth, propsValue }) {
    
      const { access_token, data } = auth;
      const api_domain = data['api_domain'];
      if (new Date(propsValue.callStartTime).getTime() > Date.now()) {
        throw new Error('Call Start Time must be in the past: this logs a completed call, and Bigin rejects a future start time with a duration.');
      }
      const payload: any = {
        Call_Start_Time: formatDateTimeKeepOffset(propsValue.callStartTime),
        Call_Duration: formatCallDuration(Number(propsValue.callDuration)),
        Call_Type: propsValue.callType,
      };
  
      if (propsValue.subject) payload.Subject = propsValue.subject;
      if (propsValue.description) payload.Description = propsValue.description;
      if (propsValue.callAgenda) payload.Call_Agenda = propsValue.callAgenda;
      if (propsValue.reminder) payload.Reminder = formatDateTime(propsValue.reminder);
      if (propsValue.dialledNumber)
        payload.Dialled_Number = propsValue.dialledNumber;
      if (propsValue.owner) payload.Owner = { id: propsValue.owner };
      if (propsValue.contactName)
        payload.Who_Id = { id: propsValue.contactName };

      const relatedTo = typeof propsValue.relatedTo === 'string' ? propsValue.relatedTo.trim() : '';
      if (relatedTo !== '' && propsValue.relatedModule) {
        const relatedModuleMap = {
          Pipelines: 'Deals',
          Companies: 'Accounts',
        };
  
        payload.$se_module =
          relatedModuleMap[
            propsValue.relatedModule as keyof typeof relatedModuleMap
          ] || 'Deals';
        payload.What_Id = { id: relatedTo };
      }
  
      if (propsValue.tag) payload.Tag = propsValue.tag.map((t: any) => ({ name: t }));

      const response = await biginApiService.createCall(
        access_token,
        api_domain,
        { data: [payload] }
      );
      
      assertWriteSucceeded(response.data?.[0]);
      return {
        message: 'Call log Entry created successfully',
        data: response.data[0],
      };
    
  },
});
