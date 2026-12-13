const HINTS: Record<string, string> = {
  InvalidClientTokenId: 'the Access Key ID is not valid for this region or account',
  UnrecognizedClientException: 'the Access Key ID is not recognised',
  SignatureDoesNotMatch: 'the Secret Access Key does not match the Access Key ID',
  AuthorizationErrorException: 'the IAM user is not allowed to perform this operation',
  AuthorizationError: 'the IAM user is not allowed to perform this operation',
  AccessDeniedException: 'the IAM user is not allowed to perform this operation',
  NotFoundException: 'the topic or subscription was not found (check the ARN, and that it is in the connection region)',
  NotFound: 'the topic or subscription was not found (check the ARN, and that it is in the connection region)',
  InvalidParameterException: 'a parameter was rejected',
  InvalidParameter: 'a parameter was rejected',
  InvalidParameterValueException: 'a parameter value was rejected',
  ParameterValueInvalid: 'a parameter value was rejected',
  ThrottledException: 'the request was throttled; try again later',
  Throttling: 'the request was throttled; try again later',
  TopicLimitExceededException: 'the account topic limit was reached',
  SubscriptionLimitExceededException: 'the subscription limit was reached',
  FilterPolicyLimitExceededException: 'the filter policy limit was reached',
  KMSAccessDeniedException: 'SNS cannot use the topic KMS key',
  KMSDisabledException: 'the topic KMS key is disabled',
  EndpointDisabledException: 'the endpoint is disabled',
  OptedOutException: 'the phone number has opted out of SMS',
  VerificationException: 'the phone number is not verified in the SMS sandbox',
  ConcurrentAccessException: 'another request is changing this resource; try again',
  StaleTagException: 'the resource is being changed by another request; try again',
};

function readStringField({ source, key }: { source: object; key: string }): string | undefined {
  const value: unknown = Reflect.get(source, key);
  return typeof value === 'string' && value !== '' ? value : undefined;
}

function hintFor({ key }: { key: string | undefined }): string | undefined {
  if (key === undefined || !Object.hasOwn(HINTS, key)) {
    return undefined;
  }
  return HINTS[key];
}

function mapSnsError({
  operation,
  write,
  timeoutAdvice,
  error,
}: {
  operation: string;
  write: boolean;
  timeoutAdvice?: string;
  error: unknown;
}): Error {
  if (!(error instanceof Error)) {
    return new Error(`Amazon SNS ${operation} failed: ${String(error)}`, { cause: error });
  }
  const name = readStringField({ source: error, key: 'name' }) ?? 'Error';
  const code = readStringField({ source: error, key: 'Code' });
  const hint = hintFor({ key: name }) ?? hintFor({ key: code });
  const detail = error.message === '' ? name : error.message;
  if (hint) {
    return new Error(`Amazon SNS ${operation} failed: ${hint} (${name}: ${detail})`, { cause: error });
  }
  if (name === 'TimeoutError' || name === 'AbortError') {
    const advice = timeoutAdvice ?? (write ? 'A write may still have been applied.' : 'Try again.');
    return new Error(`Amazon SNS ${operation} failed: the request timed out (${detail}). ${advice}`, {
      cause: error,
    });
  }
  return new Error(`Amazon SNS ${operation} failed: ${name}: ${detail}`, { cause: error });
}

function isThrottleCode({ source }: { source: object }): boolean {
  const name = readStringField({ source, key: 'name' });
  const code = readStringField({ source, key: 'Code' });
  return THROTTLE_CODES.some((throttle) => throttle === name || throttle === code);
}

function isSnsThrottle({ error }: { error: unknown }): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  if (isThrottleCode({ source: error })) {
    return true;
  }
  const cause: unknown = error.cause;
  return typeof cause === 'object' && cause !== null && isThrottleCode({ source: cause });
}

const THROTTLE_CODES = ['ThrottledException', 'Throttling'];

export { mapSnsError, isSnsThrottle };
