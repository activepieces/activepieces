import { t } from 'i18next';
import { Download } from 'lucide-react';
import React from 'react';

import { Button, ButtonProps } from '@/components/ui/button';

import { Tooltip, TooltipTrigger, TooltipContent } from '../ui/tooltip';

interface DownloadButtonProps extends ButtonProps {
  fileName: string;
  textToDownload: string;
  tooltipSide?: React.ComponentProps<typeof TooltipContent>['side'];
  mimeType?: string;
  extension?: string;
}

export const DownloadButton = ({
  fileName,
  className,
  textToDownload,
  tooltipSide,
  mimeType = 'text/plain',
  extension = 'txt',
  ...props
}: DownloadButtonProps) => {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          className={className}
          onClick={() =>
            downloadText({
              fileName,
              text: textToDownload,
              mimeType,
              extension,
            })
          }
          {...props}
        >
          <Download className="h-4 w-4"></Download>
        </Button>
      </TooltipTrigger>
      <TooltipContent side={tooltipSide}>{t('Download')}</TooltipContent>
    </Tooltip>
  );
};

function downloadText({
  fileName,
  text,
  mimeType = 'text/plain',
  extension = 'txt',
}: DownloadTextParams) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileName}.${extension}`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const downloadUtils = { downloadText };

export type DownloadTextParams = {
  fileName: string;
  text: string;
  mimeType?: string;
  extension?: string;
};
