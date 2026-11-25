'use client';

import { ApErrorParams } from '@activepieces/core-utils';
import { isAxiosError, isCancel } from 'axios';
import { t } from 'i18next';
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { Toaster as Sonner, toast, type ToasterProps } from 'sonner';

import { useTheme } from '@/components/providers/theme-provider';
import { apiErrors } from '@/lib/api-errors';

export function internalErrorMessage(): string {
  return t('Something went wrong on our side. Try again in a moment.');
}

export function internalErrorToast({
  error,
  title,
  fallback,
}: { error?: unknown; title?: string; fallback?: string } = {}) {
  if (isCancel(error)) {
    return;
  }
  console.error('internalErrorToast', errorSummary(error));
  toast.error(title ?? t('Something went wrong'), {
    description: isAxiosError(error)
      ? apiErrors.extractServerErrorMessage(
          error,
          fallback ?? internalErrorMessage(),
        )
      : fallback ?? internalErrorMessage(),
    duration: 5000,
  });
}

function errorSummary(error: unknown) {
  if (isAxiosError(error)) {
    return {
      status: error.response?.status,
      code:
        (error.response?.data as ApErrorParams | undefined)?.code ?? error.code,
      url: error.config?.url,
    };
  }
  return error instanceof Error ? error.message : error;
}

function Toaster({ ...props }: ToasterProps) {
  const { resolvedTheme } = useTheme();

  return (
    <Sonner
      theme={resolvedTheme}
      className="group"
      expand={true}
      toastOptions={{
        classNames: {
          toast: `
            data-[type=error]:text-danger-11!
            data-[type=warning]:text-warning-11!
            data-[type=success]:text-success-11!
          `,
        },
        descriptionClassName: 'text-gray-11!',
      }}
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          '--normal-text': 'var(--gray-12)',
          '--normal-bg': 'var(--panel)',
          '--normal-border': 'var(--gray-6)',
          '--border-radius': 'var(--radius-xl)',
        } as React.CSSProperties
      }
      {...props}
    />
  );
}

export { Toaster };
