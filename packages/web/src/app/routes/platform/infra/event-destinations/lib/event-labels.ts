import { ApplicationEventName } from '@activepieces/shared';
import { t } from 'i18next';

export const buildEventLabels = (): EventLabelsMap => {
  return {
    [ApplicationEventName.AGENT_CREATED]: t('Agent created'),
    [ApplicationEventName.AGENT_UPDATED]: t('Agent updated'),
    [ApplicationEventName.AGENT_DELETED]: t('Agent deleted'),
    [ApplicationEventName.AGENT_PUBLISHED]: t('Agent published'),
    [ApplicationEventName.AGENT_UNPUBLISHED]: t('Agent taken offline'),
    [ApplicationEventName.AGENT_ACTION_EXECUTED]: t('Agent ran an action'),
    [ApplicationEventName.FLOW_RUN_STARTED]: t('Flow run started'),
    [ApplicationEventName.FLOW_RUN_FINISHED]: t('Flow run finished'),
    [ApplicationEventName.FLOW_RUN_RESUMED]: t('Flow run resumed'),
    [ApplicationEventName.FLOW_RUN_RETRIED]: t('Flow run retried'),
    [ApplicationEventName.FLOW_CREATED]: t('Flow created'),
    [ApplicationEventName.FLOW_UPDATED]: t('Flow updated'),
    [ApplicationEventName.FLOW_DELETED]: t('Flow deleted'),
    [ApplicationEventName.FLOW_PIECES_UPGRADED]: t('Flow pieces upgraded'),
    [ApplicationEventName.FLOW_PIECES_REVERTED]: t('Flow pieces reverted'),
    [ApplicationEventName.FOLDER_CREATED]: t('Folder created'),
    [ApplicationEventName.FOLDER_UPDATED]: t('Folder updated'),
    [ApplicationEventName.FOLDER_DELETED]: t('Folder deleted'),
    [ApplicationEventName.CONNECTION_UPSERTED]: t('Connection saved'),
    [ApplicationEventName.CONNECTION_DELETED]: t('Connection deleted'),
    [ApplicationEventName.VARIABLE_UPSERTED]: t('Variable saved'),
    [ApplicationEventName.VARIABLE_DELETED]: t('Variable deleted'),
    [ApplicationEventName.VARIABLE_VALUE_REVEALED]: t(
      'Variable value revealed',
    ),
    [ApplicationEventName.USER_SIGNED_UP]: t('User signed up'),
    [ApplicationEventName.USER_SIGNED_IN]: t('User signed in'),
    [ApplicationEventName.USER_PASSWORD_RESET]: t('User password reset'),
    [ApplicationEventName.USER_EMAIL_VERIFIED]: t('User email verified'),
    [ApplicationEventName.USER_EMAIL_CHANGED]: t('User email changed'),
    [ApplicationEventName.SIGNING_KEY_CREATED]: t('Signing key created'),
    [ApplicationEventName.AUDIT_LOG_RETENTION_UPDATED]: t(
      'Audit log retention updated',
    ),
    [ApplicationEventName.UPGRADE_NOTE_STATUS_UPDATED]: t(
      'Upgrade note status updated',
    ),
    [ApplicationEventName.EMAIL_SIGN_IN_ENABLED]: t('Email sign-in turned on'),
    [ApplicationEventName.EMAIL_SIGN_IN_DISABLED]: t(
      'Email sign-in turned off',
    ),
    [ApplicationEventName.GOOGLE_SIGN_IN_ENABLED]: t(
      'Google sign-in turned on',
    ),
    [ApplicationEventName.GOOGLE_SIGN_IN_DISABLED]: t(
      'Google sign-in turned off',
    ),
    [ApplicationEventName.ALLOWED_DOMAIN_ADDED]: t('Allowed domain added'),
    [ApplicationEventName.ALLOWED_DOMAIN_REMOVED]: t('Allowed domain removed'),
    [ApplicationEventName.ALLOWED_DOMAIN_ENFORCEMENT_ENABLED]: t(
      'Allowed domain enforcement turned on',
    ),
    [ApplicationEventName.ALLOWED_DOMAIN_ENFORCEMENT_DISABLED]: t(
      'Allowed domain enforcement turned off',
    ),
    [ApplicationEventName.SSO_DOMAIN_ADDED]: t('SSO domain added'),
    [ApplicationEventName.SSO_DOMAIN_VERIFIED]: t('SSO domain verified'),
    [ApplicationEventName.SSO_DOMAIN_VERIFICATION_CANCELLED]: t(
      'SSO domain verification cancelled',
    ),
    [ApplicationEventName.SSO_DOMAIN_REMOVED]: t('SSO domain removed'),
    [ApplicationEventName.SSO_DOMAIN_EXPIRED]: t('SSO domain expired'),
    [ApplicationEventName.SAML_CONNECTED]: t('SAML connected'),
    [ApplicationEventName.SAML_CONNECTION_REPLACED]: t(
      'SAML connection replaced',
    ),
    [ApplicationEventName.SSO_DISABLED]: t('Single sign-on turned off'),
    [ApplicationEventName.SAML_ENABLED]: t('Single sign-on turned on'),
    [ApplicationEventName.SAML_SETUP_REMOVED]: t('SAML setup deleted'),
    [ApplicationEventName.PROJECT_ROLE_CREATED]: t('Project role created'),
    [ApplicationEventName.PROJECT_ROLE_UPDATED]: t('Project role updated'),
    [ApplicationEventName.PROJECT_ROLE_DELETED]: t('Project role deleted'),
    [ApplicationEventName.USER_INVITATION_SENT]: t('Invitation sent'),
    [ApplicationEventName.USER_INVITATION_ACCEPTED]: t('Invitation accepted'),
    [ApplicationEventName.USER_INVITATION_DELETED]: t('Invitation deleted'),
    [ApplicationEventName.PROJECT_RELEASE_CREATED]: t(
      'Project release created',
    ),
    [ApplicationEventName.PROJECT_REPLACED]: t('Project replaced'),
    [ApplicationEventName.FLOW_PUBLISHED]: t('Flow published'),
    [ApplicationEventName.FLOW_ACTIVATED]: t('Flow activated'),
    [ApplicationEventName.FLOW_DEACTIVATED]: t('Flow deactivated'),
    [ApplicationEventName.FLOW_APPROVAL_REQUESTED]: t(
      'Flow approval requested',
    ),
    [ApplicationEventName.FLOW_APPROVAL_GRANTED]: t('Flow approval granted'),
    [ApplicationEventName.FLOW_APPROVAL_REJECTED]: t('Flow approval rejected'),
    [ApplicationEventName.FLOW_APPROVAL_WITHDRAWN]: t(
      'Flow approval withdrawn',
    ),
    [ApplicationEventName.OFFICIAL_PIECE_ADDED]: t('Official piece added'),
    [ApplicationEventName.OFFICIAL_PIECE_MINOR_VERSION_ADDED]: t(
      'Official piece minor version added',
    ),
    [ApplicationEventName.OFFICIAL_PIECE_PATCH_VERSION_ADDED]: t(
      'Official piece patch version added',
    ),
  };
};

export type EventLabelsMap = Record<ApplicationEventName, string>;
