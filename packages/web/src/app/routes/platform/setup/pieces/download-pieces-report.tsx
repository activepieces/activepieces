import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { Download } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { api } from '@/lib/api';

const DownloadPiecesReportButton = () => {
  const { mutate, isPending } = useMutation({
    mutationFn: async () => {
      const blob = await api.get<Blob>(
        '/v1/platform/pieces-report.csv',
        undefined,
        {
          responseType: 'blob',
        },
      );
      const filename = `pieces-report-${new Date()
        .toISOString()
        .slice(0, 10)}.csv`;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      URL.revokeObjectURL(url);
    },
    meta: { errorTitle: t("Couldn't download apps report") },
  });

  return (
    <Button
      {...adminControl(AdminControl.PIECES_REPORT_RUN)}
      variant={'outline'}
      onClick={() => mutate()}
      loading={isPending}
      size={'sm'}
    >
      <Download />
      <span className="max-sm:sr-only">{t('Download apps report')}</span>
    </Button>
  );
};

DownloadPiecesReportButton.displayName = 'DownloadPiecesReportButton';
export { DownloadPiecesReportButton };
