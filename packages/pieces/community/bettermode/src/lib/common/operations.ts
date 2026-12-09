import { bettermodeQuery, BettermodeCredentials, readPath, uploadToSignedUrl } from './client';
import { BADGE_FIELDS, MEMBER_FIELDS, PAGE_INFO, POST_FIELDS, POST_TYPE_FIELDS, SPACE_FIELDS } from './fields';
import { bettermodeInput } from './input';
import { bettermodeMap } from './mappers';

async function createPost({
  auth,
  spaceId,
  postTypeId,
  title,
  content,
  tagNames,
  locked,
  attachmentIds,
  imageField,
  scheduledFor,
}: {
  auth: BettermodeCredentials;
  spaceId: string;
  postTypeId: string;
  title: string;
  content: string;
  tagNames: string[];
  locked: boolean | undefined;
  attachmentIds?: string[];
  imageField?: { key: string; mediaId: string };
  scheduledFor?: string;
}) {
  const input: Record<string, unknown> = {
    postTypeId,
    mappingFields: [
      { key: 'title', type: 'text', value: JSON.stringify(title) },
      { key: 'content', type: 'html', value: JSON.stringify(content) },
      ...(imageField === undefined ? [] : [{ key: imageField.key, type: 'image', value: JSON.stringify(imageField.mediaId) }]),
    ],
  };
  if (tagNames.length > 0) {
    input['tagNames'] = tagNames;
  }
  if (locked !== undefined) {
    input['locked'] = locked;
  }
  if (attachmentIds !== undefined && attachmentIds.length > 0) {
    input['attachmentIds'] = attachmentIds;
  }
  if (scheduledFor !== undefined) {
    const draft = await bettermodeQuery({
      auth,
      query: `mutation CreateDraftPost($spaceId: ID!, $input: CreateDraftPostInput!) {
  createDraftPost(spaceId: $spaceId, input: $input) {
${POST_FIELDS}
  }
}`,
      variables: { spaceId, input: { ...input, publish: false, scheduledFor } },
    });
    return bettermodeMap.post(draft['createDraftPost']);
  }
  const data = await bettermodeQuery({
    auth,
    query: `mutation CreatePost($spaceId: ID!, $input: CreatePostInput!) {
  createPost(spaceId: $spaceId, input: $input) {
${POST_FIELDS}
  }
}`,
    variables: { spaceId, input },
  });
  return publishIfDraft({ auth, post: bettermodeMap.post(data['createPost']) });
}

async function publishIfDraft({
  auth,
  post,
}: {
  auth: BettermodeCredentials;
  post: ReturnType<typeof bettermodeMap.post>;
}): Promise<ReturnType<typeof bettermodeMap.post>> {
  if (post.status !== 'DRAFT' || post.id === null) {
    return post;
  }
  const data = await bettermodeQuery({
    auth,
    query: `mutation PublishPost($postId: ID!) {
  publishPost(postId: $postId) {
${POST_FIELDS}
  }
}`,
    variables: { postId: post.id },
  });
  return bettermodeMap.post(data['publishPost']);
}

async function findPostTypeByName({
  auth,
  name,
  spaceId,
}: {
  auth: BettermodeCredentials;
  name: string;
  spaceId?: string;
}): Promise<{ id: string; name: string }> {
  const wanted = name.trim().toLowerCase();
  const spaceTypes = spaceId === undefined ? null : await listSpacePostTypes({ auth, spaceId });
  const types = spaceTypes ?? (await listAllPostTypes({ auth, context: 'post' }));
  const match = types.find((type) => type.name !== null && type.name.trim().toLowerCase() === wanted);
  if (match === undefined || match.id === null || match.name === null) {
    const available = types.map((type) => type.name).filter((typeName): typeName is string => typeName !== null);
    const scope = spaceTypes === null ? 'exists in this community' : 'is available in this space';
    throw new Error(
      `No post type named "${name}" ${scope}. Available post types: ${available.length > 0 ? available.join(', ') : 'none'}.`
    );
  }
  return { id: match.id, name: match.name };
}

async function listSpacePostTypes({
  auth,
  spaceId,
}: {
  auth: BettermodeCredentials;
  spaceId: string;
}): Promise<ReturnType<typeof bettermodeMap.postType>[] | null> {
  const data = await bettermodeQuery({
    auth,
    query: `query GetSpacePostTypes($id: ID!) {
  space(id: $id) {
    authMemberProps {
      availablePostTypes {
${POST_TYPE_FIELDS}
      }
    }
  }
}`,
    variables: { id: spaceId },
  });
  const available = readPath({ value: data, path: ['space', 'authMemberProps', 'availablePostTypes'] });
  if (!Array.isArray(available)) {
    return null;
  }
  return available
    .map((type) => bettermodeMap.postType(type))
    .filter((type) => type.context === null || type.context === 'post');
}

async function listAllPostTypes({
  auth,
  context,
}: {
  auth: BettermodeCredentials;
  context: 'post' | 'reply' | undefined;
}) {
  const results: ReturnType<typeof bettermodeMap.postType>[][] = [];
  let after: string | null = null;
  for (let pageIndex = 0; pageIndex < MAX_PAGES; pageIndex++) {
    const data = await bettermodeQuery({
      auth,
      query: `query ListPostTypes($limit: Int!, $after: String, $context: PostTypeContext) {
  postTypes(limit: $limit, after: $after, context: $context) {
    nodes {
${POST_TYPE_FIELDS}
    }
    ${PAGE_INFO}
  }
}`,
      variables: { limit: PAGE_SIZE, after, context },
    });
    const page = bettermodeMap.page({ value: data['postTypes'], map: bettermodeMap.postType });
    results.push(page.items);
    if (!page.has_more || page.next_cursor === null) {
      return results.flat();
    }
    after = page.next_cursor;
  }
  return results.flat();
}

async function findMemberByEmail({ auth, email }: { auth: BettermodeCredentials; email: string }) {
  const wanted = email.trim().toLowerCase();
  let after: string | null = null;
  for (let pageIndex = 0; pageIndex < MAX_EMAIL_PAGES; pageIndex++) {
    const data = await bettermodeQuery({
      auth,
      query: `query FindMembers($query: String!, $limit: Int!, $after: String) {
  members(query: $query, limit: $limit, after: $after) {
    nodes {
${MEMBER_FIELDS}
    }
    ${PAGE_INFO}
  }
}`,
      variables: { query: email.trim(), limit: PAGE_SIZE, after },
    });
    const page = bettermodeMap.page({ value: data['members'], map: bettermodeMap.member });
    const match = page.items.find((item) => item.email !== null && item.email.trim().toLowerCase() === wanted);
    if (match !== undefined) {
      return match;
    }
    if (!page.has_more || page.next_cursor === null) {
      return null;
    }
    after = page.next_cursor;
  }
  throw new Error(
    `Could not confirm a member with email ${email}: the search returned more than ${MAX_EMAIL_PAGES * PAGE_SIZE} partial matches. Use the member ID instead.`
  );
}

async function requireMemberByEmail({ auth, email }: { auth: BettermodeCredentials; email: string }) {
  const member = await findMemberByEmail({ auth, email });
  if (member === null || member.id === null) {
    throw new Error(
      `No member with email ${email} was found. The email must match exactly, and the connected account must be an admin to see member emails.`
    );
  }
  return { ...member, id: member.id };
}

async function changeBadge({
  auth,
  operation,
  badgeId,
  memberId,
}: {
  auth: BettermodeCredentials;
  operation: 'assignBadge' | 'revokeBadge';
  badgeId: string;
  memberId: string;
}) {
  const data = await bettermodeQuery({
    auth,
    query: BADGE_MUTATIONS[operation],
    variables: { badgeId, input: { memberId } },
  });
  const status = expectSucceeded({ value: data[operation], operation });
  return { success: true, status, badge_id: badgeId, member_id: memberId };
}

async function runActionMutation({
  auth,
  query,
  variables,
  field,
}: {
  auth: BettermodeCredentials;
  query: string;
  variables: Record<string, unknown>;
  field: string;
}): Promise<string> {
  const data = await bettermodeQuery({ auth, query, variables });
  return expectSucceeded({ value: data[field], operation: field });
}

function expectSucceeded({ value, operation }: { value: unknown; operation: string }): string {
  const status = bettermodeMap.actionStatus(value);
  if (status !== 'succeeded') {
    throw new Error(`Bettermode did not complete ${operation} (status: ${status ?? 'missing'}).`);
  }
  return status;
}

async function listBadges({ auth }: { auth: BettermodeCredentials }) {
  const data = await bettermodeQuery({
    auth,
    query: `query ListBadges {
  network {
    badges {
${BADGE_FIELDS}
    }
  }
}`,
  });
  return bettermodeMap.records(readPath({ value: data, path: ['network', 'badges'] })).map(bettermodeMap.badge);
}

async function listSpacesPage({
  auth,
  limit,
  after,
  query,
  memberId,
}: {
  auth: BettermodeCredentials;
  limit: number;
  after: string | null;
  query: string | undefined;
  memberId: string | undefined;
}) {
  const data = await bettermodeQuery({
    auth,
    query: `query ListSpaces($limit: Int!, $after: String, $query: String, $memberId: ID) {
  spaces(limit: $limit, after: $after, query: $query, memberId: $memberId) {
    nodes {
${SPACE_FIELDS}
    }
    ${PAGE_INFO}
  }
}`,
    variables: { limit, after, query, memberId },
  });
  return bettermodeMap.page({ value: data['spaces'], map: bettermodeMap.space });
}

async function addSpaceMembers({
  auth,
  spaceId,
  memberIds,
  roleId,
}: {
  auth: BettermodeCredentials;
  spaceId: string;
  memberIds: string[];
  roleId: string | undefined;
}) {
  const data = await bettermodeQuery({
    auth,
    query: `mutation AddSpaceMembers($spaceId: ID!, $input: [AddSpaceMemberInput!]!) {
  addSpaceMembers(spaceId: $spaceId, input: $input) {
    member { id name email username }
    role { id name }
  }
}`,
    variables: {
      spaceId,
      input: memberIds.map((memberId) => (roleId === undefined ? { memberId } : { memberId, roleId })),
    },
  });
  return bettermodeMap.records(data['addSpaceMembers']).map(bettermodeMap.spaceMember);
}

async function removeSpaceMembers({
  auth,
  spaceId,
  memberIds,
}: {
  auth: BettermodeCredentials;
  spaceId: string;
  memberIds: string[];
}) {
  const data = await bettermodeQuery({
    auth,
    query: `mutation RemoveSpaceMembers($spaceId: ID!, $memberIds: [ID!]!) {
  removeSpaceMembers(spaceId: $spaceId, memberIds: $memberIds) {
    status
  }
}`,
    variables: { spaceId, memberIds },
  });
  const statuses = bettermodeMap.records(data['removeSpaceMembers']).map((item) => bettermodeMap.actionStatus(item));
  const failed = statuses.length === 0 || statuses.some((status) => status !== 'succeeded');
  if (failed) {
    throw new Error(
      `Bettermode did not remove every member from the space (statuses: ${statuses.join(', ') || 'none'}). Removing a member who is not in the space fails.`
    );
  }
  return { success: true, status: 'succeeded', space_id: spaceId };
}

async function sendDirectMessage({
  auth,
  recipientId,
  content,
}: {
  auth: BettermodeCredentials;
  recipientId: string;
  content: string;
}) {
  const data = await bettermodeQuery({
    auth,
    query: `mutation SendMessage($input: SendMessageToMemberInput!) {
  sendMessageToMember(input: $input) {
    chatId
    message {
      _id
      content
      sentAt
    }
  }
}`,
    variables: { input: { recipientId, message: { content } } },
  });
  const sent = data['sendMessageToMember'];
  return {
    message_id: bettermodeMap.text(readPath({ value: sent, path: ['message', '_id'] })),
    chat_id: bettermodeMap.text(readPath({ value: sent, path: ['chatId'] })),
    recipient_id: recipientId,
    content: bettermodeMap.text(readPath({ value: sent, path: ['message', 'content'] })),
    sent_at: bettermodeMap.text(readPath({ value: sent, path: ['message', 'sentAt'] })),
  };
}

async function inviteMembers({
  auth,
  invitees,
  message,
  roleId,
  spaceIds,
}: {
  auth: BettermodeCredentials;
  invitees: { email: string; name?: string }[];
  message: string | undefined;
  roleId: string | undefined;
  spaceIds: string[];
}) {
  const input: Record<string, unknown> = { invitees };
  if (message !== undefined) {
    input['invitationMessage'] = message;
  }
  if (roleId !== undefined) {
    input['roleId'] = roleId;
  }
  if (spaceIds.length > 0) {
    input['defaultSpacesIds'] = spaceIds;
  }
  const data = await bettermodeQuery({
    auth,
    query: `mutation InviteMembers($input: InviteMembersInput!) {
  inviteMembers(input: $input) {
    id
    inviteeEmail
    inviteeName
    status
    expiresAt
    createdAt
  }
}`,
    variables: { input },
  });
  return bettermodeMap.records(data['inviteMembers']).map(bettermodeMap.invitation);
}

async function postTypeImageField({ auth, postTypeId }: { auth: BettermodeCredentials; postTypeId: string }) {
  const data = await bettermodeQuery({
    auth,
    query: `query GetPostTypeFields($id: ID!) {
  postType(id: $id) {
    name
    postFields {
      fields {
        key
        type
        archived
        typeOptions { relationType }
      }
    }
  }
}`,
    variables: { id: postTypeId },
  });
  const match = bettermodeMap
    .records(readPath({ value: data, path: ['postType', 'postFields', 'fields'] }))
    .find(
      (field) =>
        field['type'] === 'relation' &&
        field['archived'] !== true &&
        readPath({ value: field, path: ['typeOptions', 'relationType'] }) === 'Media'
    );
  const key = match?.['key'];
  if (typeof key !== 'string') {
    const name = bettermodeMap.text(readPath({ value: data, path: ['postType', 'name'] })) ?? 'this';
    throw new Error(
      `The ${name} post type has no image field, so it cannot take a cover image. Add an image field to the post type in Bettermode, or put the image in the content with an Upload Image step.`
    );
  }
  return { key };
}

async function uploadImage({
  auth,
  file,
}: {
  auth: BettermodeCredentials;
  file: { filename: string; data: Buffer };
}) {
  const contentType = imageContentType(file);
  const media = await uploadMedia({
    auth,
    kind: 'image',
    input: { contentType, name: file.filename, size: file.data.length },
    file,
  });
  return {
    media_id: media.id,
    url: media.url,
    download_url: media.downloadUrl,
    file_name: file.filename,
    content_type: contentType,
    size: file.data.length,
    html: `<figure data-type="image"><img src="${htmlAttribute(media.url)}" data-id="${htmlAttribute(media.id)}"></figure>`,
  };
}

async function uploadFile({
  auth,
  file,
}: {
  auth: BettermodeCredentials;
  file: { filename: string; data: Buffer };
}) {
  const extension = /\.([a-z0-9]+)$/i.exec(file.filename.trim())?.[1]?.toLowerCase();
  if (extension === undefined) {
    throw new Error(`"${file.filename}" has no extension. Set File Name to a name that ends in one, such as report.pdf.`);
  }
  if (file.data.length === 0) {
    throw new Error(`"${file.filename}" is empty, so it was not uploaded.`);
  }
  const contentType = FILE_CONTENT_TYPES[extension] ?? 'application/octet-stream';
  const media = await uploadMedia({
    auth,
    kind: 'file',
    input: { contentType, extension, name: file.filename, size: file.data.length },
    file,
  });
  return {
    file_id: media.id,
    url: media.url,
    download_url: media.downloadUrl,
    file_name: file.filename,
    content_type: contentType,
    size: file.data.length,
  };
}

async function uploadMedia({
  auth,
  kind,
  input,
  file,
}: {
  auth: BettermodeCredentials;
  kind: 'image' | 'file';
  input: { contentType: string; name: string; size: number; extension?: string };
  file: { filename: string; data: Buffer };
}) {
  const { query, field } = MEDIA_MUTATIONS[kind];
  const data = await bettermodeQuery({ auth, query, variables: { input: [input] } });
  const [signed] = bettermodeMap.records(data[field]);
  const mediaId = readPath({ value: signed, path: ['mediaId'] });
  const mediaUrl = readPath({ value: signed, path: ['mediaUrl'] });
  const signedUrl = readPath({ value: signed, path: ['signedUrl'] });
  const fields = readPath({ value: signed, path: ['fields'] });
  if (typeof mediaId !== 'string' || typeof mediaUrl !== 'string' || typeof signedUrl !== 'string' || typeof fields !== 'string') {
    throw new Error(`Bettermode did not return an upload address for "${file.filename}".`);
  }
  await uploadToSignedUrl({ signedUrl, fields, contentType: input.contentType, fileName: file.filename, data: file.data });
  return { id: mediaId, url: mediaUrl, downloadUrl: bettermodeMap.text(readPath({ value: signed, path: ['mediaDownloadUrl'] })) };
}

function imageContentType({ filename, data }: { filename: string; data: Buffer }): string {
  const head = data.subarray(0, 12).toString('latin1');
  if (head.startsWith('\x89PNG')) {
    return 'image/png';
  }
  if (head.startsWith('\xff\xd8\xff')) {
    return 'image/jpeg';
  }
  if (head.startsWith('GIF8')) {
    return 'image/gif';
  }
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') {
    return 'image/webp';
  }
  throw new Error(`"${filename}" is not a JPG, PNG, GIF or WebP image, so it was not uploaded.`);
}

function htmlAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function tagNames(value: unknown): string[] {
  return bettermodeInput.stringList({ value, label: 'Tags' });
}

const BADGE_MUTATIONS = {
  assignBadge: `mutation AssignBadge($badgeId: String!, $input: AssignOrRevokeBadgeInput!) {
  assignBadge(id: $badgeId, input: $input) {
    status
  }
}`,
  revokeBadge: `mutation RevokeBadge($badgeId: String!, $input: AssignOrRevokeBadgeInput!) {
  revokeBadge(id: $badgeId, input: $input) {
    status
  }
}`,
};

const SIGNED_URL_FIELDS = `fields
    mediaId
    mediaUrl
    mediaDownloadUrl
    signedUrl`;

const MEDIA_MUTATIONS = {
  image: {
    field: 'createImages',
    query: `mutation CreateImages($input: [CreateImageInput!]!) {
  createImages(input: $input) {
    ${SIGNED_URL_FIELDS}
  }
}`,
  },
  file: {
    field: 'createFiles',
    query: `mutation CreateFiles($input: [CreateFileInput!]!) {
  createFiles(input: $input) {
    ${SIGNED_URL_FIELDS}
  }
}`,
  },
};

const FILE_CONTENT_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  zip: 'application/zip',
  csv: 'text/csv',
  txt: 'text/plain',
  md: 'text/markdown',
  json: 'application/json',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
};

const PAGE_SIZE = 50;
const MAX_PAGES = 10;
const MAX_EMAIL_PAGES = 5;

export const bettermodeOps = {
  createPost,
  findPostTypeByName,
  publishIfDraft,
  listAllPostTypes,
  findMemberByEmail,
  requireMemberByEmail,
  changeBadge,
  runActionMutation,
  listBadges,
  listSpacesPage,
  addSpaceMembers,
  removeSpaceMembers,
  sendDirectMessage,
  inviteMembers,
  listSpacePostTypes,
  postTypeImageField,
  uploadImage,
  uploadFile,
  tagNames,
  MAX_PAGES,
};
