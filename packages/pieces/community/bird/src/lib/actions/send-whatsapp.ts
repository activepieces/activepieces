import { HttpMethod } from '@activepieces/pieces-common';
import {
  createAction,
  DynamicPropsValue,
  Property,
} from '@activepieces/pieces-framework';
import { z } from 'zod';
import { birdAuth } from '../auth';
import { birdClient } from '../common/client';
import { birdProps } from '../common/props';
import { birdUtils } from '../common/utils';
import { birdOutputSchemas } from '../output-schemas';

export const sendWhatsappAction = createAction({
  auth: birdAuth,
  name: 'whatsapp_send',
  displayName: 'Send WhatsApp Message',
  description: 'Send a WhatsApp text, media file, location, buttons, menu or contact card.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      "Send a free-form WhatsApp message: text, image, video, audio, document, sticker, location, reply buttons, link button, list menu, media cards, a location or contact-info request, or a contact card. WhatsApp only delivers free-form messages within 24 hours of the contact's last message, and only from a number you connected to Bird; outside that window use Send WhatsApp Template Message. The response confirms acceptance, not delivery; use Get WhatsApp Message with the returned ID. This sends a message and may incur charges. A stable Idempotency key is needed for deliberate retries; do not assume repeated calls are idempotent.",
    idempotent: false,
  },
  props: {
    from: Property.ShortText({
      displayName: 'From',
      description:
        'Your WhatsApp business number with country code. Leave empty to use your workspace default.',
      required: false,
    }),
    to: Property.ShortText({
      displayName: 'To',
      description: 'Recipient phone number with country code, for example +14155550100.',
      required: true,
    }),
    contentType: Property.StaticDropdown({
      displayName: 'Message Type',
      required: true,
      defaultValue: 'text',
      options: {
        options: [
          { label: 'Text', value: 'text' },
          { label: 'Image', value: 'image' },
          { label: 'Video', value: 'video' },
          { label: 'Audio', value: 'audio' },
          { label: 'Document', value: 'document' },
          { label: 'Sticker', value: 'sticker' },
          { label: 'Location', value: 'location' },
          { label: 'Reply buttons', value: 'buttons' },
          { label: 'Link button', value: 'cta_url' },
          { label: 'List menu', value: 'list' },
          { label: 'Media cards', value: 'carousel' },
          { label: 'Ask for location', value: 'location_request_message' },
          { label: 'Ask for contact info', value: 'request_contact_info' },
          { label: 'Contact card', value: 'contact_card' },
        ],
      },
    }),
    message: Property.DynamicProperties({
      auth: birdAuth,
      displayName: 'Message',
      required: true,
      refreshers: ['contentType'],
      props: async ({ contentType }) => messageFields({ contentType }),
    }),
    inReplyToMessageId: Property.ShortText({
      displayName: 'In Reply To Message ID',
      description: 'Quote an earlier message above this one, like replying in WhatsApp.',
      required: false,
      advanced: true,
    }),
    tags: birdProps.tags({}),
    metadata: birdProps.metadata({ required: false }),
    idempotencyKey: birdProps.idempotencyKey({ required: false }),
  },
  outputSchema: birdOutputSchemas.whatsappMessage,
  async run({ auth, propsValue }) {
    return await birdClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/v1/whatsapp/messages',
      headers: birdUtils.idempotencyHeaders({ key: propsValue.idempotencyKey }),
      body: {
        from: birdUtils.text(propsValue.from),
        to: propsValue.to,
        ...whatsappContent({
          contentType: propsValue.contentType,
          message: propsValue.message,
        }),
        in_reply_to_message_id: birdUtils.text(propsValue.inReplyToMessageId),
        tags: birdUtils.tags({ value: propsValue.tags }),
        metadata: birdUtils.object(propsValue.metadata),
      },
    });
  },
});

function messageFields({
  contentType,
}: {
  contentType: unknown;
}): DynamicPropsValue {
  const mediaUrl = Property.ShortText({
    displayName: 'File URL',
    description: 'Public URL of the file to send.',
    required: true,
  });
  const caption = Property.ShortText({
    displayName: 'Caption',
    required: false,
  });
  const bodyText = Property.ShortText({ displayName: 'Text', required: true });
  const headerText = Property.ShortText({
    displayName: 'Header',
    description: 'A short line shown above the text.',
    required: false,
  });
  const footerText = Property.ShortText({
    displayName: 'Footer',
    description: 'Small print shown below the text.',
    required: false,
  });
  const yesNoOptions = [
    { label: 'Yes', value: true },
    { label: 'No', value: false },
  ];
  switch (contentType) {
    case 'text':
      return {
        text: Property.ShortText({ displayName: 'Text', required: true }),
        previewUrl: Property.StaticDropdown({
          displayName: 'Show Link Preview',
          description: 'Show a preview of the first link in the text.',
          required: false,
          options: { options: yesNoOptions },
        }),
      };
    case 'image':
    case 'video':
      return { mediaUrl, caption };
    case 'document':
      return {
        mediaUrl,
        caption,
        filename: Property.ShortText({
          displayName: 'Filename',
          description: 'File name shown to the contact, for example invoice.pdf.',
          required: false,
        }),
      };
    case 'audio':
      return {
        mediaUrl,
        voiceNote: Property.StaticDropdown({
          displayName: 'Send as Voice Note',
          required: false,
          options: { options: yesNoOptions },
        }),
      };
    case 'sticker':
      return { mediaUrl };
    case 'location':
      return {
        latitude: Property.ShortText({
          displayName: 'Latitude',
          description: 'For example 52.3676.',
          required: true,
        }),
        longitude: Property.ShortText({
          displayName: 'Longitude',
          description: 'For example 4.9041.',
          required: true,
        }),
        locationName: Property.ShortText({
          displayName: 'Place Name',
          required: false,
        }),
        locationAddress: Property.ShortText({
          displayName: 'Address',
          description: 'Shown only when Place name is also set.',
          required: false,
        }),
      };
    case 'buttons':
      return {
        bodyText,
        buttons: Property.Array({
          displayName: 'Buttons',
          description: 'Up to 3 buttons. The ID comes back on the reply so you can tell which one was tapped.',
          required: true,
          properties: {
            id: Property.ShortText({ displayName: 'ID', required: true }),
            label: Property.ShortText({ displayName: 'Label', required: true }),
          },
        }),
        headerText,
        footerText,
      };
    case 'cta_url':
      return {
        bodyText,
        ctaText: Property.ShortText({ displayName: 'Button Text', required: true }),
        ctaUrl: Property.ShortText({ displayName: 'Button URL', required: true }),
        headerText,
        footerText,
      };
    case 'list':
      return {
        bodyText,
        listButtonText: Property.ShortText({
          displayName: 'Menu Button Text',
          description: 'Label of the button that opens the menu.',
          required: true,
        }),
        listSections: Property.Json({
          displayName: 'Sections (JSON)',
          description:
            'The menu groups, for example [{"title": "Sizes", "rows": [{"slug": "s", "title": "Small"}]}].',
          required: true,
        }),
        headerText,
        footerText,
      };
    case 'carousel':
      return {
        bodyText,
        cards: Property.Json({
          displayName: 'Cards (JSON)',
          description:
            'The cards, each with a header image or video and buttons, for example [{"header": {"type": "image", "url": "https://…"}, "body_text": "…", "buttons": [{"type": "quick_reply", "quick_reply": {"slug": "buy", "text": "Buy"}}]}].',
          required: true,
        }),
      };
    case 'location_request_message':
    case 'request_contact_info':
      return { bodyText };
    case 'contact_card':
      return {
        contactName: Property.ShortText({ displayName: 'Full Name', required: true }),
        contactPhone: Property.ShortText({ displayName: 'Phone Number', required: false }),
        contactEmail: Property.ShortText({ displayName: 'Email', required: false }),
        contactCompany: Property.ShortText({ displayName: 'Company', required: false }),
      };
    default:
      return {};
  }
}

function whatsappContent({
  contentType,
  message,
}: {
  contentType: string;
  message: Record<string, unknown> | undefined;
}): Record<string, unknown> {
  const parsed = z
    .object({
      text: z.string().nullish(),
      previewUrl: z.boolean().nullish(),
      mediaUrl: z.string().nullish(),
      caption: z.string().nullish(),
      filename: z.string().nullish(),
      voiceNote: z.boolean().nullish(),
      latitude: z.union([z.string(), z.number()]).nullish(),
      longitude: z.union([z.string(), z.number()]).nullish(),
      locationName: z.string().nullish(),
      locationAddress: z.string().nullish(),
      bodyText: z.string().nullish(),
      headerText: z.string().nullish(),
      footerText: z.string().nullish(),
      buttons: z
        .array(z.object({ id: z.string().min(1), label: z.string().min(1) }))
        .nullish(),
      ctaText: z.string().nullish(),
      ctaUrl: z.string().nullish(),
      listButtonText: z.string().nullish(),
      listSections: z.unknown(),
      cards: z.unknown(),
      contactName: z.string().nullish(),
      contactPhone: z.string().nullish(),
      contactEmail: z.string().nullish(),
      contactCompany: z.string().nullish(),
    })
    .safeParse(message ?? {});
  if (!parsed.success) {
    throw new Error('Message: fill in the fields for the chosen message type.');
  }
  const fields = parsed.data;
  const media = (extra: Record<string, unknown>) => ({
    url: birdUtils.requiredText({ value: fields.mediaUrl, label: 'File URL' }),
    ...extra,
  });
  switch (contentType) {
    case 'text':
      return {
        text: {
          body: birdUtils.requiredText({ value: fields.text, label: 'Text' }),
          preview_url: fields.previewUrl ?? undefined,
        },
      };
    case 'image':
    case 'video':
      return {
        [contentType]: media({ caption: birdUtils.text(fields.caption) }),
      };
    case 'document':
      return {
        document: media({
          caption: birdUtils.text(fields.caption),
          filename: birdUtils.text(fields.filename),
        }),
      };
    case 'audio':
      return { audio: media({ voice: fields.voiceNote ?? undefined }) };
    case 'sticker':
      return { sticker: media({}) };
    case 'location':
      return {
        location: {
          latitude: coordinate({ value: fields.latitude, label: 'Latitude' }),
          longitude: coordinate({ value: fields.longitude, label: 'Longitude' }),
          name: birdUtils.text(fields.locationName),
          address: birdUtils.text(fields.locationAddress),
        },
      };
    case 'buttons':
    case 'cta_url':
    case 'list':
    case 'carousel':
    case 'location_request_message':
    case 'request_contact_info':
      return { interactive: interactive({ type: contentType, fields }) };
    case 'contact_card': {
      const phone = birdUtils.text(fields.contactPhone);
      const email = birdUtils.text(fields.contactEmail);
      const company = birdUtils.text(fields.contactCompany);
      return {
        contact_cards: [
          {
            name: {
              formatted_name: birdUtils.requiredText({
                value: fields.contactName,
                label: 'Full name',
              }),
            },
            ...(phone ? { phone_numbers: [{ phone_number: phone }] } : {}),
            ...(email ? { emails: [{ email }] } : {}),
            ...(company ? { org: { company } } : {}),
          },
        ],
      };
    }
    default:
      throw new Error('Choose a supported message type.');
  }
}

function interactive({
  type,
  fields,
}: {
  type: string;
  fields: InteractiveFields;
}): Record<string, unknown> {
  const headerText = birdUtils.text(fields.headerText);
  const base = {
    body_text: birdUtils.requiredText({ value: fields.bodyText, label: 'Text' }),
    footer_text: birdUtils.text(fields.footerText),
    header: headerText ? { type: 'text', text: headerText } : undefined,
  };
  switch (type) {
    case 'buttons': {
      const buttons = fields.buttons ?? [];
      if (buttons.length === 0 || buttons.length > 3) {
        throw new Error('Add between 1 and 3 buttons.');
      }
      return {
        type: 'button',
        ...base,
        buttons: buttons.map(({ id, label }) => ({
          type: 'quick_reply',
          quick_reply: { slug: id, text: label },
        })),
      };
    }
    case 'cta_url':
      return {
        type: 'cta_url',
        ...base,
        cta_url: {
          text: birdUtils.requiredText({ value: fields.ctaText, label: 'Button text' }),
          url: birdUtils.requiredText({ value: fields.ctaUrl, label: 'Button URL' }),
        },
      };
    case 'list':
      return {
        type: 'list',
        ...base,
        list: {
          button_text: birdUtils.requiredText({
            value: fields.listButtonText,
            label: 'Menu button text',
          }),
          sections: requiredJsonArray({ value: fields.listSections, label: 'Sections (JSON)' }),
        },
      };
    case 'carousel':
      return {
        type: 'carousel',
        body_text: base.body_text,
        cards: requiredJsonArray({ value: fields.cards, label: 'Cards (JSON)' }),
      };
    default:
      return { type, body_text: base.body_text };
  }
}

function requiredJsonArray({
  value,
  label,
}: {
  value: unknown;
  label: string;
}): unknown[] {
  const items = birdUtils.jsonArray({ value, label });
  if (!items) {
    throw new Error(`${label} is required.`);
  }
  return items;
}

function coordinate({
  value,
  label,
}: {
  value: string | number | null | undefined;
  label: string;
}): number {
  const text = typeof value === 'number' ? String(value) : birdUtils.text(value);
  const number = Number(text);
  if (text === undefined || !Number.isFinite(number)) {
    throw new Error(`${label} must be a number.`);
  }
  return number;
}

type InteractiveFields = {
  bodyText?: string | null;
  headerText?: string | null;
  footerText?: string | null;
  buttons?: { id: string; label: string }[] | null;
  ctaText?: string | null;
  ctaUrl?: string | null;
  listButtonText?: string | null;
  listSections?: unknown;
  cards?: unknown;
};
