import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { getAccessToken, googleSlidesAuth } from '../auth';
import { slidesApi } from '../commons/common';
import { slidesIds } from '../commons/ids';
import { slidesProps } from '../commons/props';
import { slidesRequests } from '../commons/requests';
import { insertImageOutputSchema } from '../output-schemas';

export const insertImage = createAction({
  auth: googleSlidesAuth,
  name: 'insert_image',
  classification: 'WRITE',
  displayName: 'Insert Image',
  description: 'Add an image from a URL to a slide.',
  audience: 'both',
  aiMetadata: {
    description:
      'Place an image from a public URL on one slide (by number or object ID), optionally at an X/Y position and Width/Height in points (a standard 16:9 slide is 720 x 405 pt; the aspect ratio is kept). Use it to add a picture to a slide; to swap {{placeholder}} boxes for images use Replace Shapes with Image. The URL must be public, PNG/JPEG/GIF, under 50 MB. Not idempotent: each call adds another image.',
    idempotent: false,
  },
  outputSchema: insertImageOutputSchema,
  propertyGroups: [
    {
      key: 'slide',
      display: 'section',
      label: 'Slide',
      icon: 'file',
      props: ['presentation_id', 'slide_selector_info', 'slide_number', 'slide_object_id'],
    },
    {
      key: 'image',
      display: 'section',
      label: 'Image',
      icon: 'paperclip',
      props: ['image_url', 'geometry_info', 'x', 'y', 'width', 'height'],
    },
  ],
  props: {
    presentation_id: slidesProps.presentationProp(),
    slide_selector_info: slidesProps.slideSelectorInfo(),
    slide_number: slidesProps.slideNumberField(),
    slide_object_id: slidesProps.slideObjectIdField(),
    image_url: Property.ShortText({
      displayName: 'Image URL',
      description: 'Public link to a PNG, JPEG or GIF under 50 MB.',
      placeholder: 'https://example.com/chart.png',
      required: true,
    }),
    geometry_info: Property.MarkDown({
      value: "In points. Set X with Y, and Width with Height. Empty Width and Height keep the image's own size.",
      variant: MarkdownVariant.INFO,
    }),
    x: Property.Number({
      displayName: 'X',
      description: 'From the left edge.',
      required: false,
      width: 'half',
    }),
    y: Property.Number({
      displayName: 'Y',
      description: 'From the top edge.',
      required: false,
      width: 'half',
    }),
    width: Property.Number({
      displayName: 'Width',
      required: false,
      width: 'half',
    }),
    height: Property.Number({
      displayName: 'Height',
      required: false,
      width: 'half',
    }),
  },
  async run(context) {
    const presentationId = slidesIds.parsePresentationId(context.propsValue.presentation_id);
    const selector = slidesRequests.readSlideSelector({
      slideNumber: context.propsValue.slide_number,
      slideObjectId: context.propsValue.slide_object_id,
    });
    const url = slidesIds.validateImageUrl(context.propsValue.image_url);
    const { x, y, width, height } = context.propsValue;
    const geometry = slidesRequests.readImageGeometry({ x, y, width, height });
    const imageObjectId = slidesIds.generateObjectId('image');
    const accessToken = await getAccessToken(context.auth);
    const action = 'insert the image';
    const { objectId: slideObjectId, revisionId } = await slidesRequests
      .lookupSlide({ accessToken, presentationId, selector })
      .catch((error: unknown) => {
        throw slidesApi.googleApiError({ error, action });
      });
    await slidesApi
      .batchUpdate({
        accessToken,
        presentationId,
        requests: [slidesRequests.buildCreateImageRequest({ objectId: imageObjectId, slideObjectId, url, geometry })],
        requiredRevisionId: revisionId,
      })
      .catch((error: unknown) => {
        throw slidesApi.googleApiError({ error, action });
      });
    return { presentationId, slideObjectId, imageObjectId };
  },
});
