import { FlowVersionTemplate } from '@activepieces/shared';
import { t } from 'i18next';

import { templateUtils } from '@/features/flows';

export const readTemplateFile = (
  files: FileList | null,
  { onTemplate, onError }: ReadTemplateFileHandlers,
): void => {
  const file = files?.[0];
  if (!file) {
    return;
  }
  file
    .text()
    .then((text) => {
      const flowTemplate = templateUtils.extractFlow(text);
      if (flowTemplate) {
        onTemplate(flowTemplate);
      } else {
        onError(t('Invalid JSON'));
      }
    })
    .catch(() => {
      onError(t("Couldn't read file. Choose it again."));
    });
};

type ReadTemplateFileHandlers = {
  onTemplate: (template: FlowVersionTemplate) => void;
  onError: (message: string) => void;
};
