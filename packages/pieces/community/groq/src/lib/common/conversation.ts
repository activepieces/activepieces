import type { GroqChatCompletion, GroqChatMessage } from './types';

function readReply({ choice }: { choice: GroqChoice }): GroqReply {
  const { message, finish_reason } = choice;
  const content = message.content ?? '';
  return message.reasoning?.trim()
    ? { think: message.reasoning, answer: content }
    : splitThinkTags({ content, isCutOff: finish_reason === 'length' });
}

function toSaved({ messages }: { messages: GroqChatMessage[] }): GroqChatMessage[] {
  return messages.map(({ role, content, reasoning }) => {
    if (role !== 'assistant' || typeof content !== 'string') {
      return { role, content };
    }
    const { answer } = splitThinkTags({ content, isCutOff: false });
    const tagsBelongToAnswer = answer !== content && reasoning?.trim();
    return tagsBelongToAnswer ? { role, content, reasoning } : { role, content: answer };
  });
}

function toRequest({ messages }: { messages: GroqChatMessage[] }): GroqChatMessage[] {
  return messages.map(({ role, content }) => ({ role, content }));
}

function dropOldestHalf({ messages }: { messages: GroqChatMessage[] }): GroqChatMessage[] {
  return fromFirstQuestion({ messages: messages.slice(Math.ceil(messages.length / 2)) });
}

function fitStore({ messages }: { messages: GroqChatMessage[] }): GroqChatMessage[] {
  let size = Buffer.byteLength('[]', 'utf8');
  for (let index = messages.length - 1; index >= 0; index--) {
    size += Buffer.byteLength(`${JSON.stringify(messages[index])},`, 'utf8');
    if (size > MAX_STORED_BYTES) {
      return fromFirstQuestion({ messages: messages.slice(index + 1) });
    }
  }
  return messages;
}

function fromFirstQuestion({ messages }: { messages: GroqChatMessage[] }): GroqChatMessage[] {
  const firstQuestion = messages.findIndex((message) => message.role === 'user');
  return firstQuestion === -1 ? [] : messages.slice(firstQuestion);
}

function splitThinkTags({ content, isCutOff }: { content: string; isCutOff: boolean }): GroqReply {
  const closed = content.match(/<think>([\s\S]*?)<\/think>/);
  if (closed) {
    return {
      think: closed[1].trim(),
      answer: content.split('</think>').pop()?.trim() ?? '',
    };
  }
  const unclosed = isCutOff ? content.match(/^\s*<think>([\s\S]*)$/) : null;
  return unclosed
    ? { think: unclosed[1].trim(), answer: '' }
    : { think: null, answer: content };
}

const MAX_STORED_BYTES = 500 * 1000;

export const groqConversation = {
  readReply,
  toSaved,
  toRequest,
  dropOldestHalf,
  fitStore,
};

type GroqChoice = GroqChatCompletion['choices'][number];

type GroqReply = { think: string | null; answer: string };
