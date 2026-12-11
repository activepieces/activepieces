const PRODUCTION_BASE_URL = 'https://api.epasscard.com';
const DEV_BASE_URL = 'https://dev-api.epasscard.com';
const PIECE_VERSION = '0.0.1';
const REQUEST_ORIGIN = 'https://cloud.activepieces.com';

function resolveBaseUrl(): string {
  return process.env['EPASSCARD_ENV'] === 'production' ? PRODUCTION_BASE_URL : DEV_BASE_URL;
}

function encodeSegment(segment: string): string {
  return encodeURIComponent(segment);
}

const apiUrls = {
  userData: () => `${resolveBaseUrl()}/api/public/v1/get-user-data`,
  passTemplates: () => `${resolveBaseUrl()}/api/public/v1/get-pass-templates`,
  passFields: ({ templateUid }: { templateUid: string }) =>
    `${resolveBaseUrl()}/api/public/v1/pass-fields/${encodeSegment(templateUid)}`,
  stampCards: () => `${resolveBaseUrl()}/api/public/v2/stamp-cards`,
  stampCard: ({ templateUid }: { templateUid: string }) =>
    `${resolveBaseUrl()}/api/public/v2/stamp-cards/${encodeSegment(templateUid)}`,
  hooks: () => `${resolveBaseUrl()}/api/public/v2/hooks`,
  hookById: ({ hookId }: { hookId: string }) =>
    `${resolveBaseUrl()}/api/public/v2/hooks/${encodeSegment(hookId)}`,
  hooksSample: () => `${resolveBaseUrl()}/api/public/v2/hooks/sample`,
  passSearch: () => `${resolveBaseUrl()}/api/public/v2/passes/search`,
  createWalletPasses: ({ templateUid }: { templateUid: string }) =>
    `${resolveBaseUrl()}/api/public/v2/create-wallet-passes/${encodeSegment(templateUid)}`,
  updateSinglePass: () => `${resolveBaseUrl()}/api/public/v1/update-single-pass`,
  passStatus: ({ passUid }: { passUid: string }) =>
    `${resolveBaseUrl()}/api/public/v1/pass-status/${encodeSegment(passUid)}`,
  passExpire: ({ passUid }: { passUid: string }) =>
    `${resolveBaseUrl()}/api/public/v1/pass-expire/${encodeSegment(passUid)}`,
  sendPassNotification: ({ passUid }: { passUid: string }) =>
    `${resolveBaseUrl()}/api/public/v1/send-pass-notification/${encodeSegment(passUid)}`,
  createStampPass: ({ templateUid }: { templateUid: string }) =>
    `${resolveBaseUrl()}/api/public/v2/stamp-cards/${encodeSegment(templateUid)}/passes`,
  stampPass: ({ pass }: { pass: string }) =>
    `${resolveBaseUrl()}/api/public/v2/stamp-passes/${encodeSegment(pass)}`,
  stampPassStamp: ({ pass }: { pass: string }) =>
    `${resolveBaseUrl()}/api/public/v2/stamp-passes/${encodeSegment(pass)}/stamp`,
  stampPassRedeem: ({ pass }: { pass: string }) =>
    `${resolveBaseUrl()}/api/public/v2/stamp-passes/${encodeSegment(pass)}/redeem`,
  stampPassUnstamp: ({ pass }: { pass: string }) =>
    `${resolveBaseUrl()}/api/public/v2/stamp-passes/${encodeSegment(pass)}/unstamp`,
  stampPassReset: ({ pass }: { pass: string }) =>
    `${resolveBaseUrl()}/api/public/v2/stamp-passes/${encodeSegment(pass)}/reset`,
};

export const epassCardConfig = {
  resolveBaseUrl,
  apiUrls,
  pieceVersion: PIECE_VERSION,
  requestOrigin: REQUEST_ORIGIN,
  productionBaseUrl: PRODUCTION_BASE_URL,
  devBaseUrl: DEV_BASE_URL,
};
