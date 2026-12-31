export function sampleUpdatesFor(updateTypes: string[]): TelegramUpdate[] {
  if (updateTypes.length === 0) {
    return [SAMPLE_UPDATE];
  }
  return updateTypes.flatMap((type) => {
    const content = SAMPLE_CONTENT[type];
    return content ? [{ update_id: SAMPLE_UPDATE_ID, [type]: content }] : [];
  });
}

const SAMPLE_UPDATE_ID = 351114420;

const user = {
  id: 123456789,
  is_bot: false,
  first_name: 'John',
  last_name: 'Doe',
  username: 'johndoe',
  language_code: 'en',
};

const bot = {
  id: 987654321,
  is_bot: true,
  first_name: 'Example Bot',
  username: 'example_bot',
};

const privateChat = {
  id: 123456789,
  first_name: 'John',
  last_name: 'Doe',
  username: 'johndoe',
  type: 'private',
};

const group = {
  id: -1001234567890,
  title: 'Example Group',
  type: 'supergroup',
};

const channel = {
  id: -1009876543210,
  title: 'Example Channel',
  username: 'examplechannel',
  type: 'channel',
};

const message = {
  message_id: 21,
  from: user,
  chat: privateChat,
  date: 1686050152,
  text: 'Hello world',
};

const channelPost = {
  message_id: 34,
  sender_chat: channel,
  chat: channel,
  date: 1686050152,
  text: 'Hello channel',
};

const SAMPLE_CONTENT: Partial<Record<string, Record<string, unknown>>> = {
  message,
  edited_message: {
    ...message,
    edit_date: 1686050212,
    text: 'Hello world, edited',
  },
  channel_post: channelPost,
  edited_channel_post: {
    ...channelPost,
    edit_date: 1686050212,
    text: 'Hello channel, edited',
  },
  callback_query: {
    id: '530123456789012345',
    from: user,
    message: {
      message_id: 22,
      from: bot,
      chat: privateChat,
      date: 1686050152,
      text: 'Do you agree?',
      reply_markup: {
        inline_keyboard: [[{ text: 'Yes', callback_data: 'yes' }]],
      },
    },
    chat_instance: '-1234567890123456789',
    data: 'yes',
  },
  inline_query: {
    id: '530123456789012346',
    from: user,
    chat_type: 'sender',
    query: 'weather',
    offset: '',
  },
  chosen_inline_result: {
    from: user,
    query: 'weather',
    result_id: 'result-1',
  },
  poll: {
    id: '5301234567890123457',
    question: 'Which day suits you?',
    options: [
      { persistent_id: '0', text: 'Monday', voter_count: 1 },
      { persistent_id: '1', text: 'Tuesday', voter_count: 0 },
    ],
    total_voter_count: 1,
    is_closed: false,
    is_anonymous: true,
    type: 'regular',
    allows_multiple_answers: false,
    allows_revoting: true,
    members_only: false,
  },
  poll_answer: {
    poll_id: '5301234567890123457',
    user,
    option_ids: [0],
    option_persistent_ids: ['0'],
  },
  my_chat_member: {
    chat: privateChat,
    from: user,
    date: 1686050152,
    old_chat_member: { user: bot, status: 'member' },
    new_chat_member: { user: bot, status: 'kicked', until_date: 0 },
  },
  chat_member: {
    chat: group,
    from: user,
    date: 1686050152,
    old_chat_member: { user, status: 'left' },
    new_chat_member: { user, status: 'member' },
  },
  chat_join_request: {
    chat: group,
    from: user,
    user_chat_id: 123456789,
    date: 1686050152,
    bio: 'Example bio',
  },
};

export const SAMPLE_UPDATE: TelegramUpdate = {
  update_id: SAMPLE_UPDATE_ID,
  message,
};

export type TelegramUpdate = Record<string, unknown> & { update_id?: number };
