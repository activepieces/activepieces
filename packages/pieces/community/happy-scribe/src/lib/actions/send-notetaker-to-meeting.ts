import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from '../common/client';
import { happyScribeProps } from '../common/props';
import { happyScribeRows } from '../common/rows';

export const sendNotetakerToMeetingAction = createAction({
  auth: happyScribeAuth,
  name: 'send_notetaker_to_meeting',
  displayName: 'Send Notetaker to Meeting',
  description: 'Send the HappyScribe notetaker to a Zoom, Google Meet or Microsoft Teams call to record, transcribe and summarize it',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Sends the HappyScribe notetaker bot to an existing Zoom, Google Meet or Microsoft Teams call, now or at Join At. It does not create the call. Returns the meeting with Status "queued"; follow it with the Meeting triggers or Get Meeting, which carry the transcript and summary when ready. HappyScribe sends only one notetaker per meeting link and join time in an organization: while one is queued, joining or in the call, a repeat returns that same meeting unchanged, with the participants, metadata and settings of the first request. Once that meeting has ended, a repeat sends a new notetaker.',
    idempotent: false,
  },
  props: {
    meetingUrl: Property.ShortText({
      displayName: 'Meeting URL',
      description: 'The join link of the Zoom, Google Meet or Microsoft Teams call, for example https://zoom.us/j/123456789.',
      required: true,
    }),
    organizationId: happyScribeProps.organization({ description: 'The organization (workspace) that owns the recording.' }),
    joinAt: Property.DateTime({
      displayName: 'Join At',
      description: 'When the notetaker should join, a time in the future with a time zone, for example 2026-07-20T14:00:00Z. Leave empty to join now.',
      required: false,
    }),
    language: happyScribeProps.meetingLanguage({
      displayName: 'Language',
      description: 'The language spoken in the call. Leave empty to use the notetaker settings of the workspace.',
      auto: true,
      advanced: false,
    }),
    participants: Property.Array({
      displayName: 'Participants',
      description: 'The people in the call. Their names help HappyScribe label who is speaking. Up to 100.',
      required: false,
      properties: {
        name: Property.ShortText({ displayName: 'Name', required: false }),
        email: Property.ShortText({ displayName: 'Email', required: false }),
      },
    }),
    metadata: Property.Object({
      displayName: 'Metadata',
      description:
        'Your own reference data, for example a deal or customer ID. HappyScribe stores it with the meeting and returns it in Get Meeting and in every meeting trigger.',
      required: false,
    }),
    botName: Property.ShortText({
      displayName: 'Notetaker Name',
      description: 'The name the notetaker shows in the call, up to 64 characters. Leave empty for the workspace setting.',
      advanced: true,
      required: false,
    }),
    botAvatar: Property.File({
      displayName: 'Notetaker Picture',
      description: 'A JPEG picture for the notetaker in the call, up to 256 KB. Leave empty for the workspace setting.',
      advanced: true,
      required: false,
    }),
    welcomeMessage: Property.LongText({
      displayName: 'Welcome Message',
      description: 'A chat message the notetaker posts when it joins, up to 300 characters. Leave empty for the workspace setting.',
      advanced: true,
      required: false,
    }),
    recordingTrigger: Property.StaticDropdown({
      displayName: 'Start Recording',
      description: 'When the recording starts. Leave empty for the workspace setting.',
      advanced: true,
      required: false,
      options: {
        options: [
          { label: 'When the notetaker joins', value: 'call_join' },
          { label: 'When a participant joins', value: 'participant_join' },
          { label: 'When a participant speaks', value: 'participant_speak' },
          { label: 'Only when started by hand', value: 'manual' },
        ],
      },
    }),
    recordingMode: Property.StaticDropdown({
      displayName: 'Record',
      description: 'What to record. Leave empty for the workspace setting.',
      advanced: true,
      required: false,
      options: {
        options: [
          { label: 'Audio and video', value: 'audio_and_video' },
          { label: 'Audio only', value: 'audio_only' },
        ],
      },
    }),
    silenceDetection: Property.StaticDropdown({
      displayName: 'Silence Alert',
      description: 'Whether the notetaker warns the call after a long silence, in case it records nothing. Leave empty for the workspace setting.',
      advanced: true,
      required: false,
      options: {
        options: [
          { label: 'On', value: 'on' },
          { label: 'Off', value: 'off' },
        ],
      },
    }),
    summaryLanguage: happyScribeProps.meetingLanguage({
      displayName: 'Summary Language',
      description: 'The language of the written summary. Leave empty to use the language of the call.',
      auto: false,
      advanced: true,
    }),
    summaryTemplate: Property.ShortText({
      displayName: 'Summary Template',
      description: 'The ID of a summary template, or the short name of a built-in one such as sales_call. Leave empty for the workspace setting.',
      advanced: true,
      required: false,
    }),
    glossaryIds: happyScribeProps.glossaries({ description: 'Glossaries with the names and terms to get right, up to 20.', advanced: true }),
    destinationFolderId: Property.ShortText({
      displayName: 'Folder ID',
      description: 'The folder the recording is saved into. Open the folder in HappyScribe and copy the number at the end of the address.',
      advanced: true,
      required: false,
    }),
    accessLevel: Property.StaticDropdown({
      displayName: 'Who Can Open the Recording',
      description: 'Leave empty for the workspace setting.',
      advanced: true,
      required: false,
      options: {
        options: [
          { label: 'Anyone with the link', value: 'public' },
          { label: 'Everyone in the organization', value: 'organization' },
          { label: 'Participants from the organization', value: 'organization_participants' },
          { label: 'Only me', value: 'private' },
        ],
      },
    }),
    sendRecordingTo: Property.StaticDropdown({
      displayName: 'Send the Recording To',
      description: 'Who gets the recording by email. Leave empty for the workspace setting.',
      advanced: true,
      required: false,
      options: {
        options: [
          { label: 'Only me', value: 'only_me' },
          { label: 'Only internal participants', value: 'only_internal' },
          { label: 'Participants from the same organization', value: 'from_same_organization' },
          { label: 'Everyone invited', value: 'all' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    const apiKey = auth.secret_text;
    const participants = happyScribeApi.records(propsValue.participants).flatMap((person) => {
      const name = happyScribeApi.text(person['name']);
      const email = happyScribeApi.text(person['email']);
      return name === undefined && email === undefined ? [] : [{ ...(email === undefined ? {} : { email }), ...(name === undefined ? {} : { name }) }];
    });
    const metadata = happyScribeApi.isRecord(propsValue.metadata) ? propsValue.metadata : {};
    const glossaries = happyScribeApi.strings(propsValue.glossaryIds).map(happyScribeApi.numericId);
    const silence = happyScribeApi.text(propsValue.silenceDetection);
    const avatar = propsValue.botAvatar;
    if (avatar !== undefined && avatar !== null && avatar.data.length > MAX_AVATAR_BYTES) {
      throw new Error('The Notetaker Picture is too large. HappyScribe takes a JPEG of up to 256 KB.');
    }
    const settings = Object.entries({
      bot_name: happyScribeApi.text(propsValue.botName),
      bot_avatar: avatar === undefined || avatar === null ? undefined : avatar.base64,
      welcome_message: happyScribeApi.text(propsValue.welcomeMessage),
      recording_trigger: happyScribeApi.text(propsValue.recordingTrigger),
      recording_mode: happyScribeApi.text(propsValue.recordingMode),
      silence_detection: silence === undefined ? undefined : silence === 'on',
      summary_language: happyScribeApi.text(propsValue.summaryLanguage),
      summary_template: happyScribeApi.text(propsValue.summaryTemplate),
      glossaries: glossaries.length === 0 ? undefined : glossaries,
      destination_folder_id: happyScribeApi.numericId(propsValue.destinationFolderId),
      access_level: happyScribeApi.text(propsValue.accessLevel),
      send_recording_to: happyScribeApi.text(propsValue.sendRecordingTo),
    }).filter(([, value]) => value !== undefined);
    const joinAt = happyScribeApi.text(propsValue.joinAt);
    const language = happyScribeApi.text(propsValue.language);
    const organizationId = await happyScribeApi.organizationId({ apiKey, given: propsValue.organizationId });
    const body = await happyScribeApi.call({
      apiKey,
      method: HttpMethod.POST,
      path: '/meetings',
      body: {
        organization_id: organizationId,
        meeting_url: propsValue.meetingUrl.trim(),
        ...(joinAt === undefined ? {} : { join_at: joinAt }),
        ...(language === undefined ? {} : { language }),
        ...(participants.length === 0 ? {} : { participants }),
        ...(Object.keys(metadata).length === 0 ? {} : { metadata }),
        ...(settings.length === 0 ? {} : { settings: Object.fromEntries(settings) }),
      },
    });
    return happyScribeRows.meeting(body);
  },
});

const MAX_AVATAR_BYTES = 256 * 1024;
