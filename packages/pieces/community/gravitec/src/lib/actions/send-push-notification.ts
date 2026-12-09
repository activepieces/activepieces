import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { gravitecAuth } from '../auth';
import { gravitecApi } from '../common/client';

export const sendPushNotificationAction = createAction({
  auth: gravitecAuth,
  name: 'send_push_notification',
  displayName: 'Send Push Notification',
  description: 'Send a web push to all subscribers of your site, or to chosen tags, aliases, tokens or one segment',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Sends or schedules one web push notification. Send To must be set on purpose: "all" reaches every subscriber of the site, every other choice needs Recipients and is refused when that list is empty. Each call sends a new push, so a retry can send it twice. Gravitec refuses only an exact repeat of an earlier push (same title, message and audience).',
    idempotent: false,
  },
  props: {
    sendTo: Property.StaticDropdown({
      displayName: 'Send To',
      description:
        'Who gets the push. **All Subscribers** reaches every person subscribed to your site, so choose it only when you mean it. Every other choice sends only to the entries in Recipients.',
      required: true,
      options: {
        options: [
          { label: 'All Subscribers', value: 'all' },
          { label: 'Subscribers with a Tag', value: 'tags' },
          { label: 'Subscribers by Alias', value: 'aliases' },
          { label: 'Subscribers by Token', value: 'tokens' },
          { label: 'A Segment', value: 'segment' },
        ],
      },
    }),
    recipients: Property.Array({
      displayName: 'Recipients',
      description:
        'What goes here depends on Send To: tag names, aliases or subscriber tokens (up to 100, one per row), or the name of one segment exactly as it is written in Gravitec. Leave empty only for All Subscribers. If this ends up empty for any other choice, nothing is sent.',
      required: false,
    }),
    message: Property.LongText({
      displayName: 'Message',
      description: 'The text of the notification.',
      required: true,
    }),
    title: Property.ShortText({
      displayName: 'Title',
      description: 'The bold line above the message.',
      required: false,
    }),
    redirectUrl: Property.ShortText({
      displayName: 'Link',
      description: 'The page that opens when someone clicks the notification, for example https://example.com/sale.',
      required: true,
    }),
    icon: Property.ShortText({
      displayName: 'Icon URL',
      description: 'Link to a small square image shown beside the text. Gravitec accepts .jpg, .jpeg and .png files.',
      required: false,
    }),
    image: Property.ShortText({
      displayName: 'Image URL',
      description: 'Link to a large image shown under the text in browsers that support it. Gravitec accepts .jpg, .jpeg and .png files.',
      required: false,
    }),
    buttons: Property.Array({
      displayName: 'Buttons',
      description: 'Up to 2 buttons under the notification. Each needs a short label (48 characters at most) and the page it opens.',
      required: false,
      properties: {
        title: Property.ShortText({ displayName: 'Label', required: true }),
        url: Property.ShortText({ displayName: 'Link', required: true }),
      },
    }),
    sendAt: Property.DateTime({
      displayName: 'Send At',
      description: 'Leave empty to send now. Set a future time to schedule the push; include the timezone offset to be exact.',
      required: false,
      advanced: true,
    }),
    ttl: Property.Number({
      displayName: 'Time to Live (seconds)',
      description: 'How long Gravitec keeps trying to deliver to a browser that is offline. 0 to 2419200 (28 days). Leave empty for the Gravitec default.',
      required: false,
      advanced: true,
    }),
    displayTime: Property.Number({
      displayName: 'Display Time (seconds)',
      description: 'How long the notification stays on screen. 0 to 2419200. Leave empty for the Gravitec default.',
      required: false,
      advanced: true,
    }),
    pushTag: Property.ShortText({
      displayName: 'Push Tag',
      description: 'A label for this push. A newer push with the same label is expected to replace the older one on the device instead of stacking. This is not a subscriber tag.',
      required: false,
      advanced: true,
    }),
    transactional: Property.Checkbox({
      displayName: 'Transactional',
      description: 'Turn on to keep this push out of the campaign history in the Gravitec web app.',
      required: false,
      defaultValue: false,
      advanced: true,
    }),
  },
  async run({ auth, propsValue }) {
    const target = targetOf({ sendTo: propsValue.sendTo, recipients: propsValue.recipients });
    const buttons = buttonsOf(propsValue.buttons);
    const sendDate = sendDateOf(propsValue.sendAt);
    const ttl = secondsOf({ value: propsValue.ttl, field: 'Time to Live' });
    const displayTime = secondsOf({ value: propsValue.displayTime, field: 'Display Time' });
    const title = gravitecApi.text(propsValue.title);
    const icon = optionalUrl({ value: propsValue.icon, field: 'Icon URL' });
    const image = optionalUrl({ value: propsValue.image, field: 'Image URL' });
    const pushTag = gravitecApi.text(propsValue.pushTag);
    const response = await gravitecApi.call({
      auth,
      method: HttpMethod.POST,
      path: '/push',
      body: {
        payload: {
          message: gravitecApi.required({ value: propsValue.message, field: 'Message' }),
          ...(title === undefined ? {} : { title }),
          redirect_url: url({ value: propsValue.redirectUrl, field: 'Link' }),
          ...(icon === undefined ? {} : { icon }),
          ...(image === undefined ? {} : { image }),
          ...(buttons.length === 0 ? {} : { buttons }),
        },
        ...target.body,
        ...(ttl === undefined ? {} : { ttl }),
        ...(displayTime === undefined ? {} : { display_time: displayTime }),
        ...(sendDate === undefined ? {} : { send_date: sendDate }),
        ...(pushTag === undefined ? {} : { push_tag: pushTag }),
        ...(propsValue.transactional === true ? { is_transactional: true } : {}),
      },
    });
    const notificationId = gravitecApi.isRecord(response) ? gravitecApi.text(response['id']) : undefined;
    if (notificationId === undefined) {
      throw new Error(
        'Gravitec answered without a notification ID, so it probably did not send the push. Check the campaign history in Gravitec before you try again.'
      );
    }
    return {
      notification_id: notificationId,
      scheduled: sendDate !== undefined,
      send_to: target.sendTo,
      recipient_count_requested: target.count,
    };
  },
});

function targetOf({ sendTo, recipients }: { sendTo: unknown; recipients: unknown }): Target {
  const names = [...new Set((Array.isArray(recipients) ? recipients : [recipients]).flatMap((item) => gravitecApi.text(item) ?? []))];
  if (sendTo === 'all') {
    if (names.length > 0) {
      throw new Error(
        'Send To is All Subscribers, but Recipients is not empty. Clear Recipients to send to everyone, or change Send To so the push goes only to those entries.'
      );
    }
    return { sendTo, count: null, body: {} };
  }
  if (sendTo !== 'tags' && sendTo !== 'aliases' && sendTo !== 'tokens' && sendTo !== 'segment') {
    throw new Error('Choose who gets the push in Send To: all, tags, aliases, tokens or segment.');
  }
  if (names.length === 0) {
    throw new Error('Recipients is empty, so nothing was sent. Add at least one entry, or set Send To to All Subscribers if you mean to reach everyone.');
  }
  if (sendTo === 'segment') {
    if (names.length > 1) {
      throw new Error('Gravitec sends to one segment per push. Leave one segment name in Recipients.');
    }
    return { sendTo, count: 1, body: { segments: names } };
  }
  if (names.length > MAX_RECIPIENTS) {
    throw new Error(`Gravitec takes at most ${MAX_RECIPIENTS} entries per push, and Recipients has ${names.length}. Split them over several pushes.`);
  }
  return { sendTo, count: names.length, body: { audience: { [sendTo]: names } } };
}

function buttonsOf(value: unknown): { title: string; url: string }[] {
  const rows = (Array.isArray(value) ? value : []).flatMap((row) => {
    const button = gravitecApi.isRecord(row) ? row : {};
    const title = gravitecApi.text(button['title']);
    const link = gravitecApi.text(button['url']);
    if (title === undefined && link === undefined) {
      return [];
    }
    if (title === undefined || link === undefined) {
      throw new Error('Each button needs both a label and a link.');
    }
    return [{ title, url: url({ value: link, field: 'Button link' }) }];
  });
  if (rows.length > MAX_BUTTONS) {
    throw new Error(`Gravitec shows at most ${MAX_BUTTONS} buttons on a push. Remove ${rows.length - MAX_BUTTONS}.`);
  }
  return rows;
}

function sendDateOf(value: unknown): number | undefined {
  const entered = gravitecApi.text(value);
  if (entered === undefined) {
    return undefined;
  }
  const time = Date.parse(entered);
  if (Number.isNaN(time)) {
    throw new Error('Send At is not a date and time Gravitec can use. Example: 2030-01-31T09:00:00Z.');
  }
  if (time <= Date.now()) {
    throw new Error('Send At is in the past. Choose a future time, or leave it empty to send now.');
  }
  return time;
}

function secondsOf({ value, field }: { value: unknown; field: string }): number | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_SECONDS) {
    throw new Error(`${field} must be a whole number of seconds from 0 to ${MAX_SECONDS}.`);
  }
  return value;
}

function optionalUrl({ value, field }: { value: unknown; field: string }): string | undefined {
  return gravitecApi.text(value) === undefined ? undefined : url({ value, field });
}

function url({ value, field }: { value: unknown; field: string }): string {
  const entered = gravitecApi.required({ value, field });
  if (!/^https?:\/\/\S+$/i.test(entered)) {
    throw new Error(`${field} must be a full web address that starts with https:// or http://.`);
  }
  return entered;
}

const MAX_RECIPIENTS = 100;
const MAX_BUTTONS = 2;
const MAX_SECONDS = 2419200;

type Target = {
  sendTo: 'all' | 'tags' | 'aliases' | 'tokens' | 'segment';
  count: number | null;
  body: Record<string, unknown>;
};
