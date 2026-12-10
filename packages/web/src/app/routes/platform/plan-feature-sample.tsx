import { PlatformWithoutSensitiveData } from '@activepieces/shared';
import { t } from 'i18next';
import React from 'react';

import { FeatureSample } from '@/app/components/feature-sample';
import { LockedFeatureGuard } from '@/app/components/locked-feature-guard';
import { FeatureKey } from '@/features/billing';
import { platformHooks } from '@/hooks/platform-hooks';

export function PlanFeatureSample({
  feature,
  children,
}: PlanFeatureSampleProps) {
  const { platform } = platformHooks.useCurrentPlatform();
  const { isLocked, teaser } = planFeatureSamples()[feature];

  return (
    <FeatureSample
      locked={isLocked(platform.plan)}
      title={teaser.title}
      featureKey={teaser.featureKey}
    >
      {children}
    </FeatureSample>
  );
}

export function PlanFeatureGuard({
  feature,
  children,
}: PlanFeatureSampleProps) {
  const { platform } = platformHooks.useCurrentPlatform();
  const { isLocked, teaser } = planFeatureSamples()[feature];

  return (
    <LockedFeatureGuard
      locked={isLocked(platform.plan)}
      featureKey={teaser.featureKey}
      lockTitle={teaser.title}
      lockDescription={teaser.description}
      guide={
        teaser.documentationUrl
          ? { url: teaser.documentationUrl, label: t('Read the docs') }
          : undefined
      }
    >
      {children}
    </LockedFeatureGuard>
  );
}

function planFeatureSamples(): Record<PlanFeature, PlanFeatureSampleSpec> {
  return {
    sso: {
      isLocked: (plan) => !plan.ssoEnabled,
      teaser: {
        featureKey: 'SSO',
        title: t('Unlock single sign-on'),
        description: t(
          'Let members sign in with your identity provider, or let them sign up on their own.',
        ),
      },
    },
    projectRoles: {
      isLocked: (plan) => !plan.projectRolesEnabled,
      teaser: {
        featureKey: 'CUSTOM_ROLES',
        title: t('Unlock roles'),
        description: t(
          'Create custom roles and choose what each one can view and edit in a project.',
        ),
      },
    },
    templates: {
      isLocked: (plan) => !plan.manageTemplatesEnabled,
      teaser: {
        featureKey: 'TEMPLATES',
        title: t('Unlock templates'),
        description: t(
          'Turn your most common flows into templates members can start from in one click.',
        ),
      },
    },
    embedding: {
      isLocked: (plan) => !plan.embeddingEnabled,
      teaser: {
        featureKey: 'SIGNING_KEYS',
        title: t('Unlock embedding'),
        description: t(
          'Embed flows in your own product and sign each session with your keys.',
        ),
      },
    },
    apiKeys: {
      isLocked: (plan) => !plan.apiKeysEnabled,
      teaser: {
        featureKey: 'API',
        title: t('Unlock API keys'),
        description: t(
          'Create keys that let scripts and services use the API.',
        ),
      },
    },
    secretManagers: {
      isLocked: (plan) => !plan.secretManagersEnabled,
      teaser: {
        featureKey: 'SECRET_MANAGERS',
        title: t('Unlock secret managers'),
        description: t(
          'Keep connection secrets in your own vault and read them from there.',
        ),
      },
    },
    auditLogs: {
      isLocked: (plan) => !plan.auditLogEnabled,
      teaser: {
        featureKey: 'AUDIT_LOGS',
        title: t('Unlock the audit log'),
        description: t(
          'Meet your security policies with a record of who did what, and when.',
        ),
      },
    },
    eventStreaming: {
      isLocked: (plan) => !plan.eventStreamingEnabled,
      teaser: {
        featureKey: 'EVENT_DESTINATIONS',
        title: t('Unlock audit log streaming'),
        description: t(
          'Stream every audit event in OpenTelemetry (OTLP) format to Datadog, PostHog, Grafana Loki, or any OTLP backend. Or send it as raw JSON to a webhook or a handler flow.',
        ),
        documentationUrl:
          'https://www.activepieces.com/docs/admin-guide/guides/event-streaming',
      },
    },
    pieces: {
      isLocked: (plan) => !plan.managePiecesEnabled,
      teaser: {
        featureKey: 'PIECES',
        title: t('Choose which apps your members see'),
        description: t(
          'Hide apps your teams shouldn’t use and add custom apps for your own systems.',
        ),
      },
    },
    aiProviders: {
      isLocked: (plan) => !plan.aiProvidersEnabled,
      teaser: {
        featureKey: 'UNIVERSAL_AI',
        title: t('Bring your own AI keys'),
        description: t(
          'Connect your AI provider keys and choose the models your flows use.',
        ),
      },
    },
  };
}

export type PlanFeature =
  | 'sso'
  | 'projectRoles'
  | 'templates'
  | 'embedding'
  | 'apiKeys'
  | 'secretManagers'
  | 'auditLogs'
  | 'eventStreaming'
  | 'pieces'
  | 'aiProviders';

type PlanFeatureSampleSpec = {
  isLocked: (plan: PlatformWithoutSensitiveData['plan']) => boolean;
  teaser: PlanFeatureTeaser;
};

type PlanFeatureTeaser = {
  featureKey: FeatureKey;
  title: string;
  description: string;
  documentationUrl?: string;
};

type PlanFeatureSampleProps = {
  feature: PlanFeature;
  children: React.ReactNode;
};
