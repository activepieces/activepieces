import { propsValidation } from '@activepieces/pieces-common';
import { Property, createAction } from '@activepieces/pieces-framework';
import * as z from 'zod/mini';
import { heartbeatAuth } from '../auth';
import { heartbeatApi } from '../common/client';
import { heartbeatProps } from '../common/props';
import { heartbeatUsers } from '../common/users';
import { heartbeatOutputSchemas } from '../common/output-schemas';

export const heartBeatCreateUser = createAction({
  auth: heartbeatAuth,
  name: 'heartbeat_create_user',
  classification: 'WRITE',
  displayName: 'Create User',
  description: 'Creates a member in your Heartbeat community.',
  audience: 'human',
  aiMetadata: {
    description: 'Creates a member in a Heartbeat community, assigning a role and optionally groups and profile fields (bio, social links, status). Use to onboard a new person; the email must be unique to the community. Not idempotent: a second call with the same email is rejected, and with the introduction-thread option on and a bio set it also posts an introduction thread.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'account', display: 'section', label: 'Account', icon: 'user', props: ['name', 'email', 'role_id', 'group_ids'] },
    { key: 'profile', display: 'section', label: 'Profile', icon: 'text', props: ['bio', 'status', 'profile_picture', 'create_introduction_thread'] },
    { key: 'links', display: 'section', label: 'Links', icon: 'paperclip', props: ['linkedin', 'twitter', 'instagram', 'website'] },
  ],
  props: {
    name: Property.ShortText({
      displayName: 'Name',
      description: "The member's full name.",
      required: true,
      width: 'half',
    }),
    email: Property.ShortText({
      displayName: 'Email',
      description: 'Must be unique in the community.',
      required: true,
      width: 'half',
    }),
    role_id: heartbeatProps.roleDropdown,
    group_ids: heartbeatProps.groupsDropdown,
    bio: Property.ShortText({
      displayName: 'Bio',
      description: "The member's bio.",
      required: false,
    }),
    status: Property.ShortText({
      displayName: 'Status',
      description: "The member's status line.",
      required: false,
    }),
    profile_picture: Property.ShortText({
      displayName: 'Profile Picture',
      description: 'A JPG, PNG or GIF image as a data URI.',
      placeholder: 'data:image/png;base64,...',
      required: false,
    }),
    create_introduction_thread: Property.Checkbox({
      displayName: 'Create Introduction Thread',
      description: 'Posts the bio in your introductions channel. Needs a bio.',
      required: false,
    }),
    linkedin: Property.LongText({
      displayName: 'LinkedIn',
      description: 'Full URL with https://.',
      placeholder: 'https://linkedin.com/in/jane',
      required: false,
    }),
    twitter: Property.LongText({
      displayName: 'Twitter',
      description: 'Full URL with https://.',
      placeholder: 'https://twitter.com/jane',
      required: false,
    }),
    instagram: Property.LongText({
      displayName: 'Instagram',
      description: 'Full URL with https://.',
      placeholder: 'https://instagram.com/jane',
      required: false,
    }),
    website: Property.ShortText({
      displayName: 'Website',
      description: 'Full URL with https://.',
      placeholder: 'https://example.com',
      required: false,
    }),
  },
  outputSchema: heartbeatOutputSchemas.createdUser,
  async run({ auth, propsValue }) {
    await propsValidation.validateZod(
      { ...propsValue, email: propsValue.email.trim() },
      {
        email: z.string().check(z.email()),
        linkedin: z.optional(z.string().check(z.url())),
        twitter: z.optional(z.string().check(z.url())),
        instagram: z.optional(z.string().check(z.url())),
        website: z.optional(z.string().check(z.url())),
      },
    );
    return heartbeatUsers.createUser({
      token: auth.secret_text,
      body: {
        name: propsValue.name,
        email: propsValue.email.trim(),
        roleID: heartbeatApi.uuid({ value: propsValue.role_id, label: 'Role' }),
        groupIDs: heartbeatApi.listOrUndefined(heartbeatApi.uuidList({ value: propsValue.group_ids, label: 'Groups' })),
        profilePicture: heartbeatApi.optionalText(propsValue.profile_picture),
        bio: heartbeatApi.optionalText(propsValue.bio),
        status: heartbeatApi.optionalText(propsValue.status),
        linkedin: heartbeatApi.optionalText(propsValue.linkedin),
        twitter: heartbeatApi.optionalText(propsValue.twitter),
        instagram: heartbeatApi.optionalText(propsValue.instagram),
        website: heartbeatApi.optionalText(propsValue.website),
        createIntroductionThread: propsValue.create_introduction_thread,
      },
    });
  },
});
