import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { socialMediaStudioAuth } from './lib/auth';
import { socialMediaStudioClient } from './lib/common/client';
import { postEvent } from './lib/triggers/post-event';
import { addPostComment } from './lib/actions/add-post-comment';
import { approvePost } from './lib/actions/approve-post';
import { assignConversation } from './lib/actions/assign-conversation';
import { cancelPlatformSyncDelivery } from './lib/actions/cancel-platform-sync-delivery';
import { validatePostMedia } from './lib/actions/validate-post-media';
import { createAutoShareRule } from './lib/actions/create-auto-share-rule';
import { createDraft } from './lib/actions/create-draft';
import { requestMediaUpload } from './lib/actions/request-media-upload';
import { createPlatformSyncRule } from './lib/actions/create-platform-sync-rule';
import { createPost } from './lib/actions/create-post';
import { deleteAutoShareRule } from './lib/actions/delete-auto-share-rule';
import { deleteDraft } from './lib/actions/delete-draft';
import { deleteInboxMessage } from './lib/actions/delete-inbox-message';
import { deletePlatformSyncRule } from './lib/actions/delete-platform-sync-rule';
import { deletePost } from './lib/actions/delete-post';
import { deletePostComment } from './lib/actions/delete-post-comment';
import { editInboxMessage } from './lib/actions/edit-inbox-message';
import { getAccount } from './lib/actions/get-account';
import { getAccountAnalytics } from './lib/actions/get-account-analytics';
import { getAccountContentAnalytics } from './lib/actions/get-account-content-analytics';
import { getAnalyticsOverview } from './lib/actions/get-analytics-overview';
import { getAutoShareSourceOptions } from './lib/actions/get-auto-share-source-options';
import { getMessages } from './lib/actions/get-messages';
import { getDraft } from './lib/actions/get-draft';
import { getInboxOverview } from './lib/actions/get-inbox-overview';
import { getMediaFile } from './lib/actions/get-media-file';
import { getMediaRules } from './lib/actions/get-media-rules';
import { getMediaUpload } from './lib/actions/get-media-upload';
import { getPlatformSyncOverview } from './lib/actions/get-platform-sync-overview';
import { getPost } from './lib/actions/get-post';
import { getPostAnalytics } from './lib/actions/get-post-analytics';
import { getTiktokCreatorInfo } from './lib/actions/get-tiktok-creator-info';
import { getTopPosts } from './lib/actions/get-top-posts';
import { hideInboxMessage } from './lib/actions/hide-inbox-message';
import { getAutoShareRuleItems } from './lib/actions/get-auto-share-rule-items';
import { listAutoShareRules } from './lib/actions/list-auto-share-rules';
import { listAutoShareSources } from './lib/actions/list-auto-share-sources';
import { listAccounts } from './lib/actions/list-accounts';
import { listConversations } from './lib/actions/list-conversations';
import { listDiscordChannels } from './lib/actions/list-discord-channels';
import { listDrafts } from './lib/actions/list-drafts';
import { listGmbLocations } from './lib/actions/list-gmb-locations';
import { listMedia } from './lib/actions/list-media';
import { listMediaFolders } from './lib/actions/list-media-folders';
import { listPinterestBoards } from './lib/actions/list-pinterest-boards';
import { getPlatformSyncHistory } from './lib/actions/get-platform-sync-history';
import { listPosts } from './lib/actions/list-posts';
import { listApprovals } from './lib/actions/list-approvals';
import { listSavedReplies } from './lib/actions/list-saved-replies';
import { listSlackChannels } from './lib/actions/list-slack-channels';
import { listTeamMembers } from './lib/actions/list-team-members';
import { listPostComments } from './lib/actions/list-post-comments';
import { markCommentsAsRead } from './lib/actions/mark-comments-as-read';
import { pausePlatformSyncRule } from './lib/actions/pause-platform-sync-rule';
import { convertDraft } from './lib/actions/convert-draft';
import { reactToMessage } from './lib/actions/react-to-message';
import { rejectPost } from './lib/actions/reject-post';
import { replyToConversation } from './lib/actions/reply-to-conversation';
import { presignMediaUpload } from './lib/actions/presign-media-upload';
import { resubmitPost } from './lib/actions/resubmit-post';
import { resumePlatformSyncRule } from './lib/actions/resume-platform-sync-rule';
import { retryPost } from './lib/actions/retry-post';
import { retryPlatformSyncDelivery } from './lib/actions/retry-platform-sync-delivery';
import { runAutoShareRuleNow } from './lib/actions/run-auto-share-rule-now';
import { schedulePost } from './lib/actions/schedule-post';
import { searchMedia } from './lib/actions/search-media';
import { searchInboxMessages } from './lib/actions/search-inbox-messages';
import { getCalendarPosts } from './lib/actions/get-calendar-posts';
import { sendPrivateReply } from './lib/actions/send-private-reply';
import { setAutoShareRuleEnabled } from './lib/actions/set-auto-share-rule-enabled';
import { unschedulePost } from './lib/actions/unschedule-post';
import { updateAutoShareRule } from './lib/actions/update-auto-share-rule';
import { updateConversation } from './lib/actions/update-conversation';
import { updateConversationsBulk } from './lib/actions/update-conversations-bulk';
import { updateDraft } from './lib/actions/update-draft';
import { updatePlatformSyncRule } from './lib/actions/update-platform-sync-rule';
import { updatePost } from './lib/actions/update-post';
import { updateReviewComment } from './lib/actions/update-review-comment';
import { updatePostComment } from './lib/actions/update-post-comment';

export const socialMediaStudio = createPiece({
  displayName: 'Social media studio',
  description:
    'Plan, schedule and publish social posts, answer the inbox, read analytics, and run approvals, Platform Sync and Auto-share across 18 social platforms.',
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/social-media-studio.png',
  categories: [PieceCategory.MARKETING],
  auth: socialMediaStudioAuth,
  authors: ['Yasin047'],
  actions: [
    addPostComment,
    approvePost,
    assignConversation,
    cancelPlatformSyncDelivery,
    validatePostMedia,
    createAutoShareRule,
    createDraft,
    requestMediaUpload,
    createPlatformSyncRule,
    createPost,
    deleteAutoShareRule,
    deleteDraft,
    deleteInboxMessage,
    deletePlatformSyncRule,
    deletePost,
    deletePostComment,
    editInboxMessage,
    getAccount,
    getAccountAnalytics,
    getAccountContentAnalytics,
    getAnalyticsOverview,
    getAutoShareSourceOptions,
    getMessages,
    getDraft,
    getInboxOverview,
    getMediaFile,
    getMediaRules,
    getMediaUpload,
    getPlatformSyncOverview,
    getPost,
    getPostAnalytics,
    getTiktokCreatorInfo,
    getTopPosts,
    hideInboxMessage,
    getAutoShareRuleItems,
    listAutoShareRules,
    listAutoShareSources,
    listAccounts,
    listConversations,
    listDiscordChannels,
    listDrafts,
    listGmbLocations,
    listMedia,
    listMediaFolders,
    listPinterestBoards,
    getPlatformSyncHistory,
    listPosts,
    listApprovals,
    listSavedReplies,
    listSlackChannels,
    listTeamMembers,
    listPostComments,
    markCommentsAsRead,
    pausePlatformSyncRule,
    convertDraft,
    reactToMessage,
    rejectPost,
    replyToConversation,
    presignMediaUpload,
    resubmitPost,
    resumePlatformSyncRule,
    retryPost,
    retryPlatformSyncDelivery,
    runAutoShareRuleNow,
    schedulePost,
    searchMedia,
    searchInboxMessages,
    getCalendarPosts,
    sendPrivateReply,
    setAutoShareRuleEnabled,
    unschedulePost,
    updateAutoShareRule,
    updateConversation,
    updateConversationsBulk,
    updateDraft,
    updatePlatformSyncRule,
    updatePost,
    updateReviewComment,
    updatePostComment,
    createCustomApiCallAction({
      baseUrl: () => socialMediaStudioClient.baseUrl,
      auth: socialMediaStudioAuth,
      authMapping: async (auth) => ({
        'X-API-Key': auth.secret_text,
      }),
    }),
  ],
  triggers: [postEvent],
});
