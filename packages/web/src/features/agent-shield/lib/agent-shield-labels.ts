import {
  DataSensitivity,
  ShieldAction,
  ShieldCheck,
  ShieldMode,
  ShieldStage,
} from '@activepieces/core-guardrails';
import { t } from 'i18next';

function checks(): Record<ShieldCheck, string> {
  return {
    [ShieldCheck.KEYWORDS]: t('Keywords'),
    [ShieldCheck.CUSTOM_REGEX]: t('Custom regex'),
    [ShieldCheck.URLS]: t('URLs'),
    [ShieldCheck.SECRETS]: t('Secret keys'),
    [ShieldCheck.PII]: t('Sensitive data (PII)'),
    [ShieldCheck.PROMPT_INJECTION]: t('Prompt injection'),
    [ShieldCheck.JAILBREAK]: t('Jailbreak'),
    [ShieldCheck.NSFW]: t('NSFW'),
    [ShieldCheck.TOPICAL]: t('Topical alignment'),
    [ShieldCheck.CUSTOM_LLM]: t('Custom model check'),
    [ShieldCheck.TOOL_POLICY]: t('Tool approval'),
    [ShieldCheck.EXFILTRATION]: t('Data exfiltration'),
  };
}

function stages(): Record<ShieldStage, string> {
  return {
    [ShieldStage.INPUT]: t('User input'),
    [ShieldStage.TOOL_ARGS]: t('Tool arguments'),
    [ShieldStage.TOOL_RESULT]: t('Tool results'),
    [ShieldStage.MODEL_IO]: t('Model boundary'),
    [ShieldStage.OUTPUT]: t('Agent output'),
  };
}

function actions(): Record<ShieldAction, string> {
  return {
    [ShieldAction.BLOCK]: t('Block'),
    [ShieldAction.APPROVE]: t('Require approval'),
    [ShieldAction.REDACT]: t('Redact'),
    [ShieldAction.FLAG]: t('Flag'),
  };
}

function modes(): Record<ShieldMode, string> {
  return {
    [ShieldMode.ENFORCE]: t('Enforce'),
    [ShieldMode.MONITOR]: t('Monitor'),
  };
}

function sensitivities(): Record<DataSensitivity, string> {
  return {
    [DataSensitivity.RESTRICTED]: t('Restricted'),
    [DataSensitivity.CONFIDENTIAL]: t('Confidential'),
  };
}

function actionVariant(
  action: ShieldAction,
): 'destructive' | 'warning' | 'info' | 'secondary' {
  switch (action) {
    case ShieldAction.BLOCK:
      return 'destructive';
    case ShieldAction.APPROVE:
      return 'warning';
    case ShieldAction.REDACT:
      return 'info';
    case ShieldAction.FLAG:
      return 'secondary';
  }
}

export const agentShieldLabels = {
  checks,
  stages,
  actions,
  modes,
  sensitivities,
  actionVariant,
};
