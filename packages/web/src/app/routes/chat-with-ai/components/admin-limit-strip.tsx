import { t } from 'i18next';
import { Lock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import {
  NoteStrip,
  NoteStripButton,
} from '@/features/chat/components/note-strip';

import { AdminChatLimit } from '../lib/use-read-only-admin-chat';

export function AdminLimitStrip({ limit }: { limit: AdminChatLimit }) {
  const navigate = useNavigate();
  return (
    <NoteStrip
      icon={Lock}
      trailing={
        <NoteStripButton onClick={() => navigate(MCP_SETTINGS_PAGE)}>
          {t('Turn on')}
        </NoteStripButton>
      }
    >
      {COPY[limit]()}
    </NoteStrip>
  );
}

const MCP_SETTINGS_PAGE = '/platform/mcp';

const COPY: Record<AdminChatLimit, () => string> = {
  'read-only': () => t('Chat can only read settings'),
  'no-reads': () => t("Chat can't read settings"),
  nothing: () => t("Chat can't use settings"),
};
