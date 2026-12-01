import { argorantWebhookTrigger } from './webhook-trigger';

export const newReplyTrigger = argorantWebhookTrigger({
  name: 'new_reply',
  displayName: 'New Reply',
  description: 'Starts when a lead replies to one of your campaigns (away notices are left out).',
  event: 'reply.received',
  campaignFilter: true,
});

export const leadInterestedTrigger = argorantWebhookTrigger({
  name: 'lead_interested',
  displayName: 'Lead Interested',
  description: 'Starts when a reply gets the Interested or Meeting request label.',
  event: 'reply.positive',
  campaignFilter: true,
});

export const replyLabelChangedTrigger = argorantWebhookTrigger({
  name: 'reply_label_changed',
  displayName: 'Reply Label Changed',
  description: 'Starts when someone sets or changes the label of a reply.',
  event: 'reply.label_changed',
  campaignFilter: true,
});

export const emailBouncedTrigger = argorantWebhookTrigger({
  name: 'email_bounced',
  displayName: 'Email Bounced',
  description: 'Starts when a campaign email bounces.',
  event: 'email.bounced',
  campaignFilter: true,
});

export const leadUnsubscribedTrigger = argorantWebhookTrigger({
  name: 'lead_unsubscribed',
  displayName: 'Lead Unsubscribed',
  description: 'Starts when a lead opts out of your emails.',
  event: 'email.unsubscribed',
  campaignFilter: true,
});

export const emailSentTrigger = argorantWebhookTrigger({
  name: 'email_sent',
  displayName: 'Email Sent',
  description: 'Starts when campaign emails go out.',
  event: 'email.sent',
  campaignFilter: true,
});

export const leadAddedTrigger = argorantWebhookTrigger({
  name: 'lead_added',
  displayName: 'Lead Added to Campaign',
  description: 'Starts when leads are added to a campaign.',
  event: 'lead.created',
  campaignFilter: true,
});

export const campaignStatusChangedTrigger = argorantWebhookTrigger({
  name: 'campaign_status_changed',
  displayName: 'Campaign Status Changed',
  description: 'Starts when a campaign changes status.',
  event: 'campaign.status_changed',
  campaignFilter: true,
});

export const campaignPausedTrigger = argorantWebhookTrigger({
  name: 'campaign_paused',
  displayName: 'Campaign Paused',
  description: 'Starts when a campaign is paused, by you or automatically.',
  event: 'campaign.paused',
  campaignFilter: true,
});

export const campaignResumedTrigger = argorantWebhookTrigger({
  name: 'campaign_resumed',
  displayName: 'Campaign Resumed',
  description: 'Starts when a paused campaign sends again.',
  event: 'campaign.resumed',
  campaignFilter: true,
});

export const listReadyTrigger = argorantWebhookTrigger({
  name: 'list_ready',
  displayName: 'List Ready',
  description: 'Starts when a list has finished building.',
  event: 'list.ready',
  campaignFilter: false,
});

export const exportReadyTrigger = argorantWebhookTrigger({
  name: 'export_ready',
  displayName: 'Export Ready',
  description: 'Starts when an export file is ready to download.',
  event: 'export.ready',
  campaignFilter: false,
});

export const newSegmentMatchesTrigger = argorantWebhookTrigger({
  name: 'new_segment_matches',
  displayName: 'New Matches in Saved Search',
  description: 'Starts when new people match one of your saved searches.',
  event: 'segment.new_matches',
  campaignFilter: false,
});

export const verificationCompletedTrigger = argorantWebhookTrigger({
  name: 'verification_completed',
  displayName: 'Verification Completed',
  description: 'Starts when a bulk email verification has finished.',
  event: 'verification.completed',
  campaignFilter: false,
});

export const argorantTriggers = [
  newReplyTrigger,
  leadInterestedTrigger,
  replyLabelChangedTrigger,
  emailBouncedTrigger,
  leadUnsubscribedTrigger,
  emailSentTrigger,
  leadAddedTrigger,
  campaignStatusChangedTrigger,
  campaignPausedTrigger,
  campaignResumedTrigger,
  listReadyTrigger,
  exportReadyTrigger,
  newSegmentMatchesTrigger,
  verificationCompletedTrigger,
];
