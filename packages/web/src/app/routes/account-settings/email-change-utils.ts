import {
  EmailChangeAddressRefusal,
  EmailChangeBlockedPlatform,
} from '@activepieces/shared';
import { z } from 'zod';

function parseRefusalParams(error: unknown) {
  const parsed = refusalParamsSchema.safeParse(
    isRecord(error) ? error.response : undefined,
  );
  return parsed.success ? parsed.data.data.params : undefined;
}

function parseBlockedBy(error: unknown) {
  const parsed = blockedParamsSchema.safeParse(
    isRecord(error) ? error.response : undefined,
  );
  return parsed.success ? parsed.data.data.params.blockedBy : undefined;
}

function parseTooManyCodesLimit(error: unknown) {
  const parsed = tooManyCodesParamsSchema.safeParse(
    isRecord(error) ? error.response : undefined,
  );
  return parsed.success ? parsed.data.data.params.limit : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

const refusalParamsSchema = z.object({
  data: z.object({ params: EmailChangeAddressRefusal }),
});

const tooManyCodesParamsSchema = z.object({
  data: z.object({
    params: z.object({
      limit: z.enum(['RESEND_COOLDOWN', 'ADDRESS_HOURLY_LIMIT']),
    }),
  }),
});

const blockedParamsSchema = z.object({
  data: z.object({
    params: z.object({ blockedBy: z.array(EmailChangeBlockedPlatform) }),
  }),
});

export const emailChangeUtils = {
  parseBlockedBy,
  parseRefusalParams,
  parseTooManyCodesLimit,
};
