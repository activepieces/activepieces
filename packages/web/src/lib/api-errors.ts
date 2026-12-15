import { ApErrorParams, ErrorCode, isNil } from '@activepieces/core-utils';
import {
  AxiosError,
  AxiosResponse,
  HttpStatusCode,
  isAxiosError,
  isCancel,
} from 'axios';
import { t } from 'i18next';

const GENERIC_FEATURE_DISABLED_MESSAGE = 'Feature is disabled';

function serverErrorMessage(error: unknown): string | undefined {
  if (!isAxiosError(error)) {
    return undefined;
  }
  const data = error.response?.data as ApErrorParams | undefined;
  const message =
    data?.params && 'message' in data.params ? data.params.message : undefined;
  const isUsable = typeof message === 'string' && message.length > 0;
  return isUsable ? message : undefined;
}

function extractServerErrorMessage(error: unknown, fallback: string): string {
  const serverMessage = serverErrorMessage(error);
  if (serverMessage !== undefined) {
    return serverMessage;
  }
  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }
  return fallback;
}

function userFacingMessage(error: unknown, fallback: string): string {
  if (isCancel(error)) {
    return fallback;
  }
  if (isAxiosError(error)) {
    return httpErrorMessage(error) ?? fallback;
  }
  if (
    error instanceof Error &&
    error.name === 'Error' &&
    error.message.length > 0
  ) {
    return error.message;
  }
  return fallback;
}

function httpErrorMessage(error: AxiosError): string | undefined {
  const { response } = error;
  if (isNil(response)) {
    return t("Couldn't reach the server. Check your connection and try again.");
  }
  const code = (response.data as ApErrorParams | undefined)?.code;
  const message = serverErrorMessage(error);
  if (
    code === ErrorCode.ENTITY_NOT_FOUND ||
    response.status === HttpStatusCode.NotFound
  ) {
    return message ?? t('It may have been deleted. Refresh the page.');
  }
  switch (code) {
    case ErrorCode.AUTHORIZATION:
    case ErrorCode.PERMISSION_DENIED:
      return message ?? t("You don't have permission to do this.");
    case ErrorCode.FEATURE_DISABLED:
      return isNil(message) || message === GENERIC_FEATURE_DISABLED_MESSAGE
        ? t("Your plan doesn't include this feature.")
        : message;
  }
  if (!isClientError(response.status)) {
    return undefined;
  }
  return message ?? clientErrorMessage(response);
}

function isClientError(status: number): boolean {
  return status >= 400 && status < 500;
}

function clientErrorMessage({
  status,
  data,
}: AxiosResponse): string | undefined {
  if (
    !isClientError(status) ||
    typeof data !== 'object' ||
    isNil(data) ||
    !('message' in data) ||
    typeof data.message !== 'string' ||
    data.message.trim().length === 0
  ) {
    return undefined;
  }
  const isSchemaValidation =
    'code' in data && data.code === 'FST_ERR_VALIDATION';
  return isSchemaValidation
    ? t("Some values aren't valid. Check them and try again.")
    : data.message.trim();
}

export const apiErrors = {
  serverErrorMessage,
  extractServerErrorMessage,
  userFacingMessage,
};
