function refusedRequest({ apiMessage }: { apiMessage: string }): string {
  return `EpassCard refused this request: ${apiMessage} If the key has expired, create a new one under Settings → API keys.`;
}

function ambiguousPass({ pass }: { pass: string }): string {
  return `More than one pass matches "${pass}". Use the Pass ID or a unique field value.`;
}

export const epassCardErrorMessages = {
  invalidApiKey:
    'Your EpassCard API key no longer works. Reconnect your EpassCard account in Activepieces with a current key.',
  originNotAllowed:
    'This API key only works from certain websites. In EpassCard, create a new API key for Activepieces with Allowed domains set to "all", then reconnect.',
  firewall:
    "EpassCard's firewall stopped this request before it reached EpassCard. Try again in a few minutes. If it keeps happening, contact EpassCard support.",
  milestoneChoiceRequired: 'Several rewards are ready on this pass. Choose one in the Reward field.',
  hookLimitReached:
    'Your EpassCard account already has the most Activepieces connections it can have (100). Turn off flows you no longer use, then turn this one on again.',
  instantTriggersUnavailable:
    "EpassCard can't turn on instant triggers right now. Try turning the flow on again later, and contact EpassCard support if it keeps failing.",
  alreadyStamped: 'This checkpoint is already stamped on this pass.',
  noOpenCheckpoint: 'No checkpoint is open right now. Name a checkpoint in the Checkpoint field.',
  unstampLocked:
    "This card doesn't allow taking stamps back. Turn on \"Allow unstamp\" for the card in EpassCard.",
  rateLimited: 'EpassCard is busy. Try this step again in a few minutes.',
  serverErrorInRun:
    "EpassCard couldn't finish this step. Run the flow again in a few minutes. If it keeps failing, contact EpassCard support.",
  serverErrorOnToggle:
    "EpassCard couldn't finish this. Try again in a few minutes. If it keeps failing, contact EpassCard support.",
  noDetails: 'EpassCard gave no details.',
  noDetailsHint: 'EpassCard gave no details. Check the values in this step and try again.',
  originNotAllowedApiMessage: 'Request origin is not allowed for this API key',
  refusedRequest,
  ambiguousPass,
};
