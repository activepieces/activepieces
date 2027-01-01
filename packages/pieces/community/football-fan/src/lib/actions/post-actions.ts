import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { commentDropdown, footballFanAuth, footballFanRequest, postDropdown, requestId } from '../common';

const enc = encodeURIComponent;

export const editCaption = createAction({
  auth: footballFanAuth,
  name: 'edit_caption',
  displayName: 'Edit Caption',
  description: 'Change the caption of one of your posts.',
  props: {
    postId: postDropdown(true),
    caption: Property.LongText({ displayName: 'Caption', required: true }),
  },
  async run({ auth, propsValue }) {
    return footballFanRequest(auth, HttpMethod.PATCH, `/v1/posts/${enc(String(propsValue.postId))}`, {
      caption: propsValue.caption,
    });
  },
});

export const deletePost = createAction({
  auth: footballFanAuth,
  name: 'delete_post',
  displayName: 'Delete Post',
  description: 'Delete one of your posts. You tap Allow in Football Fan first.',
  props: { postId: postDropdown(true) },
  async run({ auth, propsValue }) {
    await footballFanRequest(auth, HttpMethod.DELETE, `/v1/posts/${enc(String(propsValue.postId))}`);
    return { deleted: true, postId: propsValue.postId };
  },
});

export const getPostStats = createAction({
  auth: footballFanAuth,
  name: 'get_post_stats',
  displayName: 'Get Post Stats',
  description: 'Views, likes, comments, shares and gifts for one of your posts.',
  props: { postId: postDropdown(true) },
  async run({ auth, propsValue }) {
    return footballFanRequest(auth, HttpMethod.GET, `/v1/posts/${enc(String(propsValue.postId))}/stats`);
  },
});

export const replyToComment = createAction({
  auth: footballFanAuth,
  name: 'reply_to_comment',
  displayName: 'Comment or Reply',
  description: 'Comment on a post, or reply to a comment on it.',
  props: {
    postId: postDropdown(true),
    text: Property.LongText({ displayName: 'Text', required: true }),
    parentId: commentDropdown('Reply To Comment', false),
  },
  async run({ auth, propsValue }) {
    return footballFanRequest(auth, HttpMethod.POST, `/v1/posts/${enc(String(propsValue.postId))}/comments`, {
      body: propsValue.text,
      clientRequestId: requestId(),
      ...(propsValue.parentId ? { parentId: propsValue.parentId } : {}),
    });
  },
});

export const hideComment = createAction({
  auth: footballFanAuth,
  name: 'hide_comment',
  displayName: 'Hide Comment',
  description: 'Hide a comment on one of your posts. You tap Allow in Football Fan first.',
  props: { commentId: commentDropdown('Comment', true) },
  async run({ auth, propsValue }) {
    await footballFanRequest(auth, HttpMethod.DELETE, `/v1/comments/${enc(String(propsValue.commentId))}`);
    return { hidden: true, commentId: propsValue.commentId };
  },
});
