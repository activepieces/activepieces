import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { getCurrentMemberAction, getNetworkAction } from './lib/actions/ai/account';
import {
  assignBadgeToMemberAction,
  listBadgesAction,
  listEventsAction,
  listModerationItemsAction,
  registerForEventAction,
  revokeBadgeFromMemberAction,
} from './lib/actions/ai/community';
import {
  deleteMemberAction,
  findMemberByEmailAction,
  getMemberAction,
  inviteMembersAction,
  listMembersAction,
  sendDirectMessageAction,
  suspendMemberAction,
  unsuspendMemberAction,
  updateMemberAction,
} from './lib/actions/ai/members';
import {
  addReactionAction,
  createPostAction,
  createReplyAction,
  deletePostAction,
  getPostAction,
  hidePostAction,
  listPostsAction,
  listPostTypesAction,
  listRepliesAction,
  listTagsAction,
  movePostAction,
  pinPostAction,
  removeReactionAction,
  searchPostsAction,
  unhidePostAction,
  unpinPostAction,
  updatePostAction,
} from './lib/actions/ai/posts';
import {
  addMemberToSpaceAction,
  getSpaceAction,
  listSpaceMembersAction,
  listSpacesAction,
  removeMemberFromSpaceAction,
} from './lib/actions/ai/spaces';
import { addSpaceMemberAction } from './lib/actions/add-space-member';
import { assignBadgeAction } from './lib/actions/assign-badge';
import { createDiscussionAction } from './lib/actions/create-discussion';
import { createPostInSpaceAction } from './lib/actions/create-post';
import { createQuestionAction } from './lib/actions/create-question';
import { inviteMemberAction } from './lib/actions/invite-member';
import { removeSpaceMemberAction } from './lib/actions/remove-space-member';
import { revokeBadgeAction } from './lib/actions/revoke-badge';
import { sendMessageToMemberAction } from './lib/actions/send-message-to-member';
import { uploadFileAction } from './lib/actions/upload-file';
import { uploadImageAction } from './lib/actions/upload-image';
import { bettermodeCustomApiCall } from './lib/actions/custom-api-call';
import { bettermodeAuth } from './lib/auth';
import { newMemberTrigger } from './lib/triggers/new-member';
import { newPostTrigger } from './lib/triggers/new-post';
import { newReplyTrigger } from './lib/triggers/new-reply';

export const bettermode = createPiece({
  displayName: 'Bettermode',
  description:
    'Feature-rich engagement platform. Browse beautifully designed templates, each flexible for precise customization to your needs.',
  auth: bettermodeAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/bettermode.png',
  categories: [PieceCategory.MARKETING],
  authors: ['joeworkman', 'kishanprmr', 'MoShizzle', 'abuaboud'],
  actions: [
    createDiscussionAction,
    createQuestionAction,
    assignBadgeAction,
    revokeBadgeAction,
    createPostInSpaceAction,
    addSpaceMemberAction,
    removeSpaceMemberAction,
    inviteMemberAction,
    sendMessageToMemberAction,
    uploadImageAction,
    uploadFileAction,
    getCurrentMemberAction,
    getNetworkAction,
    listSpacesAction,
    getSpaceAction,
    listSpaceMembersAction,
    addMemberToSpaceAction,
    removeMemberFromSpaceAction,
    listPostTypesAction,
    listPostsAction,
    searchPostsAction,
    getPostAction,
    createPostAction,
    updatePostAction,
    deletePostAction,
    listRepliesAction,
    createReplyAction,
    addReactionAction,
    removeReactionAction,
    pinPostAction,
    unpinPostAction,
    hidePostAction,
    unhidePostAction,
    movePostAction,
    listTagsAction,
    findMemberByEmailAction,
    getMemberAction,
    listMembersAction,
    updateMemberAction,
    inviteMembersAction,
    suspendMemberAction,
    unsuspendMemberAction,
    deleteMemberAction,
    sendDirectMessageAction,
    listBadgesAction,
    assignBadgeToMemberAction,
    revokeBadgeFromMemberAction,
    listEventsAction,
    registerForEventAction,
    listModerationItemsAction,
    bettermodeCustomApiCall,
  ],
  triggers: [newPostTrigger, newMemberTrigger, newReplyTrigger],
});

