import { createAction, Property } from '@activepieces/pieces-framework';
import { postwithAuth } from '../common/auth';
import { createPost, goesOut, parseList, PinterestBoard } from '../common/client';
import { accountsDropdown, pinterestBoardsDropdown } from '../common/props';

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

export const createPostAction = createAction({
  auth: postwithAuth,
  name: 'create_post',
  displayName: 'Create Post',
  description:
    'Makes a post for one or more accounts and schedules it, now or at a time you choose. Turn off "Schedule it" to keep it as a draft.',
  classification: 'WRITE',
  audience: 'both',
  aiMetadata: {
    description:
      'Creates a Postwith post for up to 10 connected accounts (Instagram, Facebook, TikTok, YouTube, Pinterest, Threads, LinkedIn) with a caption and up to 10 photos or one video, then schedules it to go out now or at a set time unless "Schedule it" is off. YouTube needs a title and who can watch; Pinterest needs a board for each Pinterest account. Returns the postId and the version made for each account.',
    idempotent: false,
  },
  props: {
    accountIds: accountsDropdown,
    caption: Property.LongText({
      displayName: 'Caption',
      description: 'Up to 2,200 characters, or 3,000 when every account is on LinkedIn.',
      required: true,
    }),
    mediaLinks: Property.Array({
      displayName: 'Media Links',
      description:
        'Public https links straight to the files, in the order they show: one video, or up to 10 photos. Postwith copies them in first.',
      required: false,
    }),
    mediaIds: Property.Array({
      displayName: 'Media IDs',
      description: 'Media already in Postwith (the mediaId from Add Media from Link). They come after any links.',
      required: false,
    }),
    when: Property.StaticDropdown({
      displayName: 'When',
      required: true,
      defaultValue: 'now',
      options: {
        disabled: false,
        options: [
          { label: 'Now', value: 'now' },
          { label: 'At a date and time', value: 'later' },
        ],
      },
    }),
    goesOutAt: Property.DateTime({
      displayName: 'Date and Time',
      description: 'When the post goes out, up to a year ahead. Used when When is "At a date and time".',
      required: false,
    }),
    timeZone: Property.ShortText({
      displayName: 'Time Zone',
      description:
        'Your time zone, like America/New_York. A date and time without an offset is read in it.',
      required: false,
      defaultValue: 'UTC',
    }),
    schedule: Property.Checkbox({
      displayName: 'Schedule it',
      description: 'Turn off to keep the post as a draft in Postwith. Schedule Post sends it later.',
      required: false,
      defaultValue: true,
    }),
    name: Property.ShortText({
      displayName: 'Name',
      description: 'A short name for the post that only you see in Postwith.',
      required: false,
    }),
    title: Property.ShortText({
      displayName: 'Title',
      description: "Required for YouTube (the video's title). Also the Pin's title, and a TikTok photo post's.",
      required: false,
    }),
    altText: Property.ShortText({
      displayName: 'Alt Text',
      description: 'Describes the image for people using screen readers.',
      required: false,
    }),
    youtubeWhoCanWatch: Property.StaticDropdown({
      displayName: 'YouTube: Who Can Watch',
      description: 'Required when a YouTube channel is chosen.',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Public', value: 'public' },
          { label: 'Unlisted', value: 'unlisted' },
          { label: 'Private', value: 'private' },
        ],
      },
    }),
    youtubeMadeForKids: Property.Checkbox({
      displayName: 'YouTube: Made for Kids',
      description: "Your own answer to YouTube's question.",
      required: false,
      defaultValue: false,
    }),
    pinterestBoards: pinterestBoardsDropdown,
    pinterestLink: Property.ShortText({
      displayName: 'Pinterest: Link',
      description: 'Where the Pin leads.',
      required: false,
    }),
    tiktokPostMode: Property.StaticDropdown({
      displayName: 'TikTok: How to Post',
      description:
        'Post directly, or send it to the TikTok inbox as a draft you finish in the TikTok app. Left empty: direct when Who Can View is set, otherwise the inbox.',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Post directly', value: 'direct' },
          { label: 'Send to the TikTok inbox', value: 'inbox' },
        ],
      },
    }),
    tiktokWhoCanView: Property.StaticDropdown({
      displayName: 'TikTok: Who Can View',
      description: 'For direct posts.',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Everyone', value: 'everyone' },
          { label: 'Friends', value: 'friends' },
          { label: 'Followers', value: 'followers' },
          { label: 'Only me', value: 'only_me' },
        ],
      },
    }),
    tiktokAllowComments: Property.Checkbox({
      displayName: 'TikTok: Allow Comments',
      description: 'For direct posts.',
      required: false,
      defaultValue: false,
    }),
    linkedinWhoCanSee: Property.StaticDropdown({
      displayName: 'LinkedIn: Who Can See',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Anyone', value: 'anyone' },
          { label: 'Connections only', value: 'connections' },
        ],
      },
    }),
    aiGenerated: Property.Checkbox({
      displayName: 'Made with AI',
      description: 'Marks the post as made with AI on Instagram and TikTok.',
      required: false,
      defaultValue: false,
    }),
    topic: Property.ShortText({
      displayName: 'Topic',
      description: "What the post is about, so Postwith can tell you which topics do best.",
      required: false,
    }),
    campaign: Property.ShortText({
      displayName: 'Campaign',
      description: 'The campaign it belongs to.',
      required: false,
    }),
    series: Property.ShortText({
      displayName: 'Series',
      description: 'The series it belongs to.',
      required: false,
    }),
  },
  async run(context) {
    const props = context.propsValue;
    const timeZone = text(props.timeZone)?.trim() ?? 'UTC';
    return createPost(
      context.auth.secret_text,
      {
        accountIds: parseList(props.accountIds),
        caption: props.caption ?? '',
        mediaLinks: parseList(props.mediaLinks),
        mediaIds: parseList(props.mediaIds),
        when: goesOut(props.when, props.goesOutAt, timeZone),
        timeZone,
        options: {
          name: text(props.name),
          title: text(props.title),
          altText: text(props.altText),
          youtubeWhoCanWatch: text(props.youtubeWhoCanWatch),
          youtubeMadeForKids: props.youtubeMadeForKids === true,
          pinterestBoards: (props.pinterestBoards ?? []) as PinterestBoard[],
          pinterestLink: text(props.pinterestLink),
          tiktokPostMode: text(props.tiktokPostMode),
          tiktokWhoCanView: text(props.tiktokWhoCanView),
          tiktokAllowComments: props.tiktokWhoCanView ? props.tiktokAllowComments === true : undefined,
          linkedinWhoCanSee: text(props.linkedinWhoCanSee),
          aiGenerated: props.aiGenerated === true,
          topic: text(props.topic),
          campaign: text(props.campaign),
          series: text(props.series),
        },
      },
      props.schedule !== false
    );
  },
});
