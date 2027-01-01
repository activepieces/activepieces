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
  const { isLocked, teaser } = PLAN_FEATURE_SAMPLES[feature];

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
  const { isLocked, teaser } = PLAN_FEATURE_SAMPLES[feature];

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

const PLAN_FEATURE_SAMPLES: Record<PlanFeature, PlanFeatureSampleSpec> = {
  agentShield: {
    isLocked: (plan) => !plan.agentsEnabled,
    teaser: {
      featureKey: 'AGENTS',
      title: 'Enable Agent Shield',
      description:
        'Guard agents against prompt injection, data leaks and unsafe tool calls, and keep sensitive data away from model providers.',
    },
  },
  sso: {
    isLocked: (plan) => !plan.ssoEnabled,
    teaser: {
      featureKey: 'SSO',
      title: 'Enable Single Sign On',
      description:
        'Let your users sign in with your current SSO provider or give them self serve sign up access',
    },
  },
  projectRoles: {
    isLocked: (plan) => !plan.projectRolesEnabled,
    teaser: {
      featureKey: 'CUSTOM_ROLES',
      title: 'Enable Roles & Access',
      description:
        'Create custom roles, set default projects for new members, and choose whether they get a personal project.',
    },
  },
  globalConnections: {
    isLocked: (plan) => !plan.globalConnectionsEnabled,
    teaser: {
      featureKey: 'GLOBAL_CONNECTIONS',
      title: 'Enable Global Connections',
      description: 'Manage platform-wide connections to external systems.',
    },
  },
  templates: {
    isLocked: (plan) => !plan.manageTemplatesEnabled,
    teaser: {
      featureKey: 'TEMPLATES',
      title: 'Unlock Templates',
      description:
        'Convert the most common automations into reusable templates 1 click away from your users',
    },
  },
  embedding: {
    isLocked: (plan) => !plan.embeddingEnabled,
    teaser: {
      featureKey: 'SIGNING_KEYS',
      title: 'Unlock Embedding Through JS SDK',
      description: 'Enable signing keys to access embedding functionalities.',
    },
  },
  apiKeys: {
    isLocked: (plan) => !plan.apiKeysEnabled,
    teaser: {
      featureKey: 'API',
      title: 'Enable API Keys',
      description: 'Create and manage API keys to access Activepieces APIs.',
    },
  },
  secretManagers: {
    isLocked: (plan) => !plan.secretManagersEnabled,
    teaser: {
      featureKey: 'SECRET_MANAGERS',
      title: 'Enable Secret Managers',
      description: 'Manage your secrets from a single and secure place',
    },
  },
  auditLogs: {
    isLocked: (plan) => !plan.auditLogEnabled,
    teaser: {
      featureKey: 'AUDIT_LOGS',
      title: 'Unlock Audit Logs',
      description:
        'Comply with internal and external security policies by tracking activities done within your account',
    },
  },
  eventStreaming: {
    isLocked: (plan) => !plan.eventStreamingEnabled,
    teaser: {
      featureKey: 'EVENT_DESTINATIONS',
      title: 'Unlock Event Streaming',
      description:
        'Stream every audit event in OpenTelemetry (OTLP) format to Datadog, PostHog, Grafana Loki, or any OTLP backend. Or send it as raw JSON to a webhook or a handler flow.',
      documentationUrl:
        'https://www.activepieces.com/docs/admin-guide/guides/event-streaming',
    },
  },
  pieces: {
    isLocked: (plan) => !plan.managePiecesEnabled,
    teaser: {
      featureKey: 'PIECES',
      title: 'Choose which pieces your users see',
      description:
        'Hide what your teams should not use and add private pieces for your own systems.',
    },
  },
  aiProviders: {
    isLocked: (plan) => !plan.aiProvidersEnabled,
    teaser: {
      featureKey: 'UNIVERSAL_AI',
      title: 'Unlock AI Center',
      description:
        'Bring your own AI provider keys and choose the models that power your automations',
    },
  },
};

type PlanFeature =
  | 'sso'
  | 'projectRoles'
  | 'globalConnections'
  | 'templates'
  | 'embedding'
  | 'apiKeys'
  | 'secretManagers'
  | 'auditLogs'
  | 'eventStreaming'
  | 'pieces'
  | 'aiProviders'
  | 'agentShield';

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
