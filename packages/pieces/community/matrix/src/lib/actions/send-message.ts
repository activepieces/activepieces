import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { matrixAuth } from '../auth';
import { matrixClient } from '../common/client';
import { matrixCommon } from '../common/common';
import { matrixIds } from '../common/ids';
import { matrixOutputSchemas } from '../common/output-schemas';

const MAX_DROPDOWN_ROOMS = 200;

const roomDropdown = Property.Dropdown({
  auth: matrixAuth,
  displayName: 'Room',
  description: 'A mapped value must be a room ID like !abc123:example.org.',
  required: false,
  refreshers: [],
  options: async ({ auth }) => {
    if (!auth) {
      return { disabled: true, placeholder: 'Connect your Matrix account first', options: [] };
    }
    try {
      const rooms = await matrixCommon.joinedRoomIds({ auth: auth.props });
      const shown = rooms.slice(0, MAX_DROPDOWN_ROOMS);
      const options = await matrixCommon.mapLimited({
        items: shown,
        limit: 5,
        fn: async (roomId) => ({ label: (await matrixCommon.roomName({ auth: auth.props, roomId })) ?? roomId, value: roomId }),
      });
      options.sort((a, b) => a.label.localeCompare(b.label));
      return {
        disabled: false,
        options,
        placeholder:
          rooms.length > shown.length ? `Showing ${shown.length} of ${rooms.length} rooms; use Room Alias for others` : undefined,
      };
    } catch (error) {
      return {
        disabled: true,
        placeholder: error instanceof Error ? `Could not load rooms: ${error.message}` : 'Could not load rooms',
        options: [],
      };
    }
  },
});

export const sendMessage = createAction({
  auth: matrixAuth,
  name: 'send_message',
  classification: 'WRITE',
  displayName: 'Send Message',
  description: 'Send a message to a room',
  audience: 'human',
  outputSchema: matrixOutputSchemas.sent,
  propertyGroups: [
    { key: 'destination', display: 'section', label: 'Send to', icon: 'send', props: ['room_info', 'room', 'room_alias'] },
    { key: 'message', display: 'section', label: 'Message', icon: 'text', props: ['message'] },
  ],
  props: {
    room_info: Property.MarkDown({
      value: 'Pick a joined room, or enter its Room Alias. Room wins if both are set.',
      variant: MarkdownVariant.INFO,
    }),
    room: roomDropdown,
    room_alias: Property.ShortText({
      displayName: 'Room Alias',
      description: 'Used when no Room is picked.',
      placeholder: '#room:example.org',
      required: false,
    }),
    message: Property.LongText({
      displayName: 'Message',
      description: 'Markdown is rendered.',
      placeholder: 'Hello **team**, the build is ready.',
      required: true,
    }),
  },
  async run({ auth, propsValue, run, step }) {
    const message = matrixClient.messageText({ value: propsValue.message, label: 'Message' });
    const picked = matrixClient.optionalText(propsValue.room);
    const alias = matrixClient.optionalText(propsValue.room_alias);
    if (picked === undefined && alias === undefined) {
      throw new Error('Pick a Room or fill Room Alias.');
    }
    const roomId =
      picked !== undefined
        ? matrixIds.roomId(picked)
        : (await matrixCommon.resolveAlias({ auth: auth.props, alias: matrixIds.roomAlias(alias) })).roomId;
    const content = await matrixCommon.buildTextContent({ text: message, msgtype: 'm.text', format: 'markdown' });
    return matrixIds.withTransactionId({
      value: undefined,
      run,
      step,
      parts: [roomId, content],
      send: (txnId) => matrixCommon.sendEvent({ auth: auth.props, roomId, eventType: 'm.room.message', content, txnId }),
    });
  },
});
