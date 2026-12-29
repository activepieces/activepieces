import { createAction, Property } from '@activepieces/pieces-framework';
import { pinterestAuth } from '../common/auth';
import { getAccessTokenOrThrow } from '@activepieces/pieces-common';
import { pinterestOperations } from '../common/operations';
import {
  adAccountIdDropdown,
  boardIdDropdown,
  boardSectionIdDropdown,
  pinIdMultiSelectDropdown,
} from '../common/props';
import { createPinActionOutputSchema } from '../output-schemas';

export const createPin = createAction({
  auth: pinterestAuth,
  name: 'createPin',
  classification: 'WRITE',
  outputSchema: createPinActionOutputSchema,
  displayName: 'Create Pin',
  description: 'Create a Pin on a board from an image URL or base64 image.',
  audience: 'human',
  aiMetadata: {
    description:
      'Creates a Pin on a Pinterest board from a hosted image URL or a base64 image; this action cannot publish video. Use to publish visual content to a board the user owns. Requires a valid board_id and an image; each call creates a new Pin, so it is not idempotent. Product tags are added in a second request after the Pin is created: if Pinterest refuses them the step fails, but the Pin already exists.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'destination',
      display: 'section',
      label: 'Save To',
      icon: 'inbox',
      props: ['board_id', 'board_section_id'],
    },
    {
      key: 'content',
      display: 'section',
      label: 'Pin',
      icon: 'file',
      props: [
        'title',
        'description',
        'media_source_type',
        'media_url',
        'link',
      ],
    },
  ],
  props: {
    ad_account_id: adAccountIdDropdown,
    board_id: boardIdDropdown,
    board_section_id: boardSectionIdDropdown,
    title: Property.ShortText({
      displayName: 'Title',
      required: true,
      description: 'Up to 100 characters.',
      placeholder: 'e.g. 10 easy summer salads',
    }),
    description: Property.LongText({
      displayName: 'Description',
      required: false,
      description: 'Up to 800 characters.',
    }),
    media_source_type: Property.StaticDropdown({
      displayName: 'Media Type',
      required: true,
      defaultValue: 'image_url',
      display: 'cards',
      options: {
        options: [
          {
            label: 'Image URL',
            value: 'image_url',
            description: 'JPG or PNG link',
            icon: 'file',
          },
          {
            label: 'Base64',
            value: 'image_base64',
            description: 'Encoded data',
            icon: 'code',
          },
        ],
      },
    }),
    media_url: Property.ShortText({
      displayName: 'Media',
      required: true,
      description: 'Public image URL, or base64 data for the Base64 type.',
      placeholder: 'https://example.com/photo.jpg',
    }),
    link: Property.ShortText({
      displayName: 'Destination Link',
      required: false,
      description: 'Opens when someone clicks the Pin.',
      placeholder: 'https://example.com',
    }),
    dominant_color: Property.ShortText({
      displayName: 'Dominant Color',
      description: 'Hex color shown while the image loads.',
      placeholder: '#6E7874',
      required: false,
      advanced: true,
    }),
    alt_text: Property.ShortText({
      displayName: 'Alt Text',
      description:
        'Describes the image for screen readers. Up to 500 characters.',
      required: false,
      advanced: true,
    }),
    parent_pin_id: Property.ShortText({
      displayName: 'Parent Pin ID',
      description: 'ID of the Pin this one was saved from.',
      placeholder: '1234567890123456789',
      required: false,
      advanced: true,
    }),
    sponsor_id: Property.ShortText({
      displayName: 'Sponsor ID',
      description:
        'Partner account for paid partnership Pins. Closed beta only.',
      required: false,
      advanced: true,
    }),
    product_tags: pinIdMultiSelectDropdown,
    note: Property.ShortText({
      displayName: 'Note',
      description: 'Pinterest no longer supports notes. This is not saved.',
      required: false,
      advanced: true,
    }),
    is_removable: Property.Checkbox({
      displayName: 'Ad-Only Pin',
      description:
        "Goes to your Ad-only Pins board instead of the chosen one, and is not shown on your profile.",
      required: false,
      defaultValue: false,
      advanced: true,
    }),
  },
  async run({ auth, propsValue }) {
    return await pinterestOperations.createPin({
      accessToken: getAccessTokenOrThrow(auth),
      ...propsValue,
    });
  },
});
