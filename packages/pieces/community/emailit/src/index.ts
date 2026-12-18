import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { addSubscriberAction, addSubscriberByIdAction } from './lib/actions/add-subscriber';
import { addSuppressionAction } from './lib/actions/add-suppression';
import {
  createAudienceAction,
  deleteAudienceAction,
  listSubscribersAction,
  updateAudienceAction,
} from './lib/actions/audiences';
import {
  exitAutomationAction,
  listAutomationsAction,
  triggerAutomationAction,
} from './lib/actions/automations';
import {
  cancelCampaignAction,
  createCampaignAction,
  getCampaignAction,
  listCampaignsAction,
  sendCampaignAction,
} from './lib/actions/campaigns';
import { cancelEmailAction } from './lib/actions/cancel-email';
import {
  createOrderAction,
  upsertCartAction,
  upsertProductAction,
} from './lib/actions/commerce';
import {
  addContactTagsAction,
  deleteContactAction,
  listContactsAction,
  removeContactTagsAction,
  updateContactScoreAction,
} from './lib/actions/contacts';
import { emailitCustomApiCall } from './lib/actions/custom-api-call';
import { createDomainAction, deleteDomainAction } from './lib/actions/domains';
import { listEventsAction, trackEventsBatchAction } from './lib/actions/events';
import { findContactAction } from './lib/actions/find-contact';
import {
  getFormAction,
  listFormsAction,
  listSegmentContactsAction,
  listSegmentsAction,
} from './lib/actions/forms-and-segments';
import { forwardEmailAction } from './lib/actions/forward-email';
import { getDomainAction, getDomainByIdAction } from './lib/actions/get-domain';
import { getEmailAction } from './lib/actions/get-email';
import { getEmailBodyAction } from './lib/actions/get-email-body';
import { listAudiencesAction } from './lib/actions/list-audiences';
import { listDomainsAction } from './lib/actions/list-domains';
import { listEmailsAction } from './lib/actions/list-emails';
import { listTemplatesAction } from './lib/actions/list-templates';
import { removeSubscriberAction, removeSubscriberByIdAction } from './lib/actions/remove-subscriber';
import { removeSuppressionAction } from './lib/actions/remove-suppression';
import { rescheduleEmailAction } from './lib/actions/reschedule-email';
import { retryEmailAction } from './lib/actions/retry-email';
import { sendEmailAction } from './lib/actions/send-email';
import { sendEmailAiAction } from './lib/actions/send-email-ai';
import { listSuppressionsAction } from './lib/actions/suppressions';
import {
  createTemplateAction,
  deleteTemplateAction,
  getTemplateAction,
  publishTemplateAction,
  updateTemplateAction,
} from './lib/actions/templates';
import { trackEventAction } from './lib/actions/track-event';
import { updateSubscriberAction, updateSubscriberByIdAction } from './lib/actions/update-subscriber';
import { upsertContactAction, upsertContactByIdAction } from './lib/actions/upsert-contact';
import {
  createVerificationListAction,
  getVerificationListAction,
  getVerificationListResultsAction,
} from './lib/actions/verifications';
import { verifyDomainAction, verifyDomainByIdAction } from './lib/actions/verify-domain';
import { verifyEmailAddressAction } from './lib/actions/verify-email-address';
import { emailitAuth } from './lib/auth';
import { contactSubscribedTrigger } from './lib/triggers/contact-subscribed';
import { contactUnsubscribedTrigger } from './lib/triggers/contact-unsubscribed';
import { emailBouncedTrigger } from './lib/triggers/email-bounced';
import { emailClickedTrigger } from './lib/triggers/email-clicked';
import { emailComplainedTrigger } from './lib/triggers/email-complained';
import { emailDeliveredTrigger } from './lib/triggers/email-delivered';
import { emailFailedTrigger } from './lib/triggers/email-failed';
import { emailOpenedTrigger } from './lib/triggers/email-opened';
import { formSubmittedTrigger } from './lib/triggers/form-submitted';
import { inboundEmailReceivedTrigger } from './lib/triggers/inbound-email-received';
import { watchEventTrigger } from './lib/triggers/watch-event';

export const emailit = createPiece({
  displayName: 'Emailit',
  description: 'Send transactional & marketing emails, verify addresses, manage contacts/audiences/campaigns, and react to signed real-time webhooks with Emailit API v2',
  logoUrl: 'https://cdn.activepieces.com/pieces/emailit.svg',
  categories: [PieceCategory.COMMUNICATION, PieceCategory.PRODUCTIVITY],
  minimumSupportedRelease: '0.88.2',
  authors: ['dennisklappe', 'onyedikachi-david', 'CodeSkills'],
  auth: emailitAuth,
  actions: [
    // Emails
    sendEmailAction,
    sendEmailAiAction,
    getEmailAction,
    getEmailBodyAction,
    listEmailsAction,
    rescheduleEmailAction,
    cancelEmailAction,
    retryEmailAction,
    forwardEmailAction,
    // Contacts, Tags & Lead Scoring
    findContactAction,
    listContactsAction,
    upsertContactAction,
    upsertContactByIdAction,
    deleteContactAction,
    addContactTagsAction,
    removeContactTagsAction,
    updateContactScoreAction,
    // Audiences & Subscribers
    listAudiencesAction,
    createAudienceAction,
    updateAudienceAction,
    deleteAudienceAction,
    listSubscribersAction,
    addSubscriberAction,
    addSubscriberByIdAction,
    updateSubscriberAction,
    updateSubscriberByIdAction,
    removeSubscriberAction,
    removeSubscriberByIdAction,
    // Suppressions
    listSuppressionsAction,
    addSuppressionAction,
    removeSuppressionAction,
    // Templates
    listTemplatesAction,
    getTemplateAction,
    createTemplateAction,
    updateTemplateAction,
    publishTemplateAction,
    deleteTemplateAction,
    // Campaigns
    listCampaignsAction,
    getCampaignAction,
    createCampaignAction,
    sendCampaignAction,
    cancelCampaignAction,
    // Automations
    listAutomationsAction,
    triggerAutomationAction,
    exitAutomationAction,
    // Forms & Segments
    listFormsAction,
    getFormAction,
    listSegmentsAction,
    listSegmentContactsAction,
    // Domains
    listDomainsAction,
    getDomainAction,
    getDomainByIdAction,
    createDomainAction,
    verifyDomainAction,
    verifyDomainByIdAction,
    deleteDomainAction,
    // Email Verification
    verifyEmailAddressAction,
    createVerificationListAction,
    getVerificationListAction,
    getVerificationListResultsAction,
    // Events
    trackEventAction,
    trackEventsBatchAction,
    listEventsAction,
    // eCommerce (Pro+)
    upsertProductAction,
    createOrderAction,
    upsertCartAction,
    // Custom API Call
    emailitCustomApiCall,
  ],
  triggers: [
    emailDeliveredTrigger,
    emailBouncedTrigger,
    emailComplainedTrigger,
    emailOpenedTrigger,
    emailClickedTrigger,
    emailFailedTrigger,
    inboundEmailReceivedTrigger,
    formSubmittedTrigger,
    contactSubscribedTrigger,
    contactUnsubscribedTrigger,
    watchEventTrigger,
  ],
});
