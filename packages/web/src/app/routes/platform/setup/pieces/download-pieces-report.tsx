import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { toast } from 'sonner';

import { api } from '@/lib/api';

export const useDownloadPiecesReport = () =>
  useMutation({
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
    onError: () => {
      toast.error(t('Failed to download pieces report'));
    },
  });
