import type { AppConnectionType } from '@activepieces/pieces-framework';

export type GroqAuthValue = {
  type: AppConnectionType.SECRET_TEXT;
  secret_text: string;
};

export type GroqModel = { id: string };

export type GroqModelList = { object: string; data: GroqModel[] };

export type GroqChatMessage = { role: string; content: unknown; reasoning?: string | null };

export type GroqChatCompletion = {
  model?: string;
  choices: {
    finish_reason?: string | null;
    message: {
      role: string;
      content?: string | null;
      reasoning?: string | null;
    };
  }[];
};
