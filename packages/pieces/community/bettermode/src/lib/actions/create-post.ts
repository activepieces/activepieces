import { createAction, Property } from '@activepieces/pieces-framework';
import { bindTokenStore } from '../common/client';
import { bettermodeAuth } from '../auth';
import { bettermodeInput } from '../common/input';
import { bettermodeOps } from '../common/operations';
import { memberSpacesDropdown, spacePostTypesDropdown } from '../common/props';
import { bettermodeSchemas } from '../common/schemas';

export const createPostInSpaceAction = createAction({
  name: 'create_post_in_space',
  classification: 'WRITE',
  auth: bettermodeAuth,
  displayName: 'Create Post',
  description: 'Create a post of any type in a space, now or at a set time',
  audience: 'human',
  aiMetadata: {
    description:
      'Publishes a post of a chosen post type into a space the connected member has joined, with optional tags, cover image, attachments and a future publish time. Agents should use List Post Types and Create Post instead. Each call creates a separate post, so retries duplicate.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'destination', display: 'section', label: 'Post in', icon: 'inbox', props: ['spaceId', 'postTypeId'] },
    {
      key: 'post',
      display: 'section',
      label: 'Post',
      icon: 'text',
      props: ['title', 'content', 'tagNames', 'coverImage', 'attachmentIds', 'publishAt'],
    },
  ],
  props: {
    spaceId: memberSpacesDropdown,
    postTypeId: spacePostTypesDropdown,
    title: Property.ShortText({
      displayName: 'Title',
      placeholder: 'Welcome to the community!',
      required: true,
    }),
    content: Property.LongText({
      displayName: 'Content',
      description: 'Plain text or HTML. To show an image, add the Image HTML of an Upload Image step.',
      placeholder: '<p>Share the details here.</p>',
      required: true,
    }),
    tagNames: Property.ShortText({
      displayName: 'Tags',
      description: 'Comma-separated tag names. Leave empty for no tags.',
      placeholder: 'onboarding, feedback',
      required: false,
    }),
    coverImage: Property.File({
      displayName: 'Cover Image',
      description:
        'A JPG, PNG, GIF or WebP file, or a link to one. Only for post types that have an image field; it goes into the first one.',
      required: false,
    }),
    attachmentIds: Property.Array({
      displayName: 'Attachments',
      description: 'The File ID of each Upload File step to attach.',
      required: false,
    }),
    publishAt: Property.DateTime({
      displayName: 'Publish At',
      description:
        'Leave empty to publish now. Set a future time and Bettermode keeps the post as a draft until then. Scheduling may need an admin account.',
      required: false,
    }),
    locked: Property.Checkbox({
      displayName: 'Locked',
      description: 'Lock the post so nobody can reply.',
      advanced: true,
      required: false,
      defaultValue: false,
    }),
  },
  outputSchema: bettermodeSchemas.scheduledPost,
  async run(context) {
    bindTokenStore({ credentials: context.auth.props, store: context.store });
    const auth = context.auth.props;
    const props = context.propsValue;
    const spaceId = bettermodeInput.requireText({ value: props.spaceId, label: 'Space' });
    const postTypeId = bettermodeInput.requireText({ value: props.postTypeId, label: 'Post Type' });
    const title = bettermodeInput.requireText({ value: props.title, label: 'Title' });
    const content = bettermodeInput.requireText({ value: props.content, label: 'Content' });
    const scheduledFor = futureTime(bettermodeInput.optionalText(props.publishAt));
    const cover = props.coverImage ?? undefined;
    const imageField =
      cover === undefined
        ? undefined
        : {
            key: (await bettermodeOps.postTypeImageField({ auth, postTypeId })).key,
            mediaId: (await bettermodeOps.uploadImage({ auth, file: { filename: cover.filename, data: cover.data } })).media_id,
          };
    const post = await bettermodeOps.createPost({
      auth,
      spaceId,
      postTypeId,
      title,
      content,
      tagNames: bettermodeOps.tagNames(props.tagNames),
      locked: bettermodeInput.optionalBoolean({ value: props.locked, label: 'Locked' }) ?? false,
      attachmentIds: bettermodeInput.stringList({ value: props.attachmentIds, label: 'Attachments' }),
      imageField,
      scheduledFor,
    });
    return { ...post, scheduled_for: scheduledFor ?? null };
  },
});

function futureTime(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const time = Date.parse(value);
  if (Number.isNaN(time)) {
    throw new Error(`Publish At is not a date and time: "${value}".`);
  }
  if (time <= Date.now()) {
    throw new Error('Publish At must be in the future. Leave it empty to publish now.');
  }
  return new Date(time).toISOString();
}
