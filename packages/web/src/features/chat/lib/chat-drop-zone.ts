import { createContext, useContext } from 'react';

const ChatDropZoneContext = createContext<DropZone | null>(null);

export const ChatDropZoneProvider = ChatDropZoneContext.Provider;

export function useChatDropZone(): DropZone | null {
  return useContext(ChatDropZoneContext);
}

export type DropZone = () => HTMLElement | null;
