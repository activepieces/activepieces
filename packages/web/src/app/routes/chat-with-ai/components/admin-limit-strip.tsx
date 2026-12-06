import { t } from 'i18next';
import { Lock } from 'lucide-react';

import { NoteStrip } from '@/features/chat/components/note-strip';

import { AdminChatLimit } from '../lib/use-read-only-admin-chat';

export function AdminLimitStrip({ limit }: { limit: AdminChatLimit }) {
  return <NoteStrip icon={Lock}>{COPY[limit]()}</NoteStrip>;
}

const COPY: Record<AdminChatLimit, () => string> = {
  'read-only': () => t('Read-only. I can read settings, not change them.'),
  'no-reads': () => t('Admin reads are off. Changes still ask first.'),
  nothing: () => t('Admin settings are off in this chat.'),
};
