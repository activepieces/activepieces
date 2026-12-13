import { t } from 'i18next';

import { internalErrorMessage } from '@/components/ui/sonner';
import { api } from '@/lib/api';
import { apiErrors } from '@/lib/api-errors';

const OFFICIAL_TEMPLATE_MESSAGE = 'Cannot update official or shared templates';

function reason(error: unknown): string {
  if (api.serverErrorMessage(error) === OFFICIAL_TEMPLATE_MESSAGE) {
    return t("Official and shared templates can't be edited.");
  }
  return apiErrors.userFacingMessage(error, internalErrorMessage());
}

export const templateErrors = { reason };
