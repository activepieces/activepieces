import { createContext, useContext } from 'react';

import { FileUploadProps } from '@/components/prompt-kit/file-upload';

const ChatDropZoneContext = createContext<DropZone | null>(null);

export function useChatDropZone(): DropZone | null {
  return useContext(ChatDropZoneContext);
}

export const ChatDropZoneProvider = ChatDropZoneContext.Provider;

type DropZone = FileUploadProps['dropZone'];
