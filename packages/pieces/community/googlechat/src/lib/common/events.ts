function readMessages(body: unknown): MessageEvent[] {
  const data = decodeEventData(body);

  if (isMessageEvent(data)) {
    return [data];
  }

  if (isRecord(data) && Array.isArray(data['messages'])) {
    return data['messages'].filter(isMessageEvent);
  }

  return [];
}

function mentionsUser({
  event,
  userName,
}: {
  event: MessageEvent;
  userName?: string;
}): boolean {
  const annotations = event.message['annotations'];

  if (!Array.isArray(annotations)) {
    return false;
  }

  return annotations.some(
    (annotation) =>
      isRecord(annotation) &&
      annotation['type'] === 'USER_MENTION' &&
      (!userName || mentionedUserName(annotation) === userName)
  );
}

function decodeEventData(body: unknown): unknown {
  if (!isRecord(body) || !isRecord(body['message'])) {
    return undefined;
  }

  const data = body['message']['data'];

  return typeof data === 'string' && data
    ? JSON.parse(Buffer.from(data, 'base64').toString('utf-8'))
    : undefined;
}

function mentionedUserName(annotation: Record<string, unknown>): unknown {
  const userMention = annotation['userMention'];

  return isRecord(userMention) && isRecord(userMention['user'])
    ? userMention['user']['name']
    : undefined;
}

function isMessageEvent(value: unknown): value is MessageEvent {
  return isRecord(value) && isRecord(value['message']);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

type MessageEvent = {
  message: Record<string, unknown>;
};

export const chatEvents = { readMessages, mentionsUser };
