import { t } from 'i18next';
import { ArrowUp, LucideIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';

export function AllItemsPrompt({
  heading,
  description,
  placeholder,
  ideas,
}: {
  heading: string;
  description: string;
  placeholder: string;
  ideas: AllItemsIdea[];
}) {
  const navigate = useNavigate();
  const [prompt, setPrompt] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const canSend = prompt.trim().length > 0;

  const send = () => {
    if (!canSend) return;
    useChatPanel.getState().newChat(prompt.trim());
    navigate('/chat');
  };

  const pickIdea = (idea: AllItemsIdea) => {
    setPrompt(idea.prompt);
    inputRef.current?.focus();
  };

  return (
    <section className="relative flex flex-col items-center gap-5 overflow-hidden px-4 pt-14 pb-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-full bg-[radial-gradient(50%_80%_at_50%_0%,var(--accent-3),transparent)]"
      />
      <div className="relative flex flex-col items-center gap-1.5 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">{heading}</h1>
        <p className="text-sm text-gray-11">{description}</p>
      </div>
      <form
        className="relative flex w-full max-w-[640px] flex-col gap-2 rounded-2xl border bg-panel p-3 shadow-[0_1px_2px_#0A0A0A0A,0_4px_12px_-2px_#0A0A0A14] focus-within:border-gray-8"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <textarea
          ref={inputRef}
          rows={2}
          value={prompt}
          aria-label={heading}
          placeholder={placeholder}
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
          className="min-h-12 w-full resize-none bg-transparent px-1 text-sm outline-none placeholder:text-gray-10"
        />
        <div className="flex items-center justify-between">
          <span className="px-1 text-xs text-gray-11">
            {t('Chat builds it for you')}
          </span>
          <Button
            type="submit"
            size="icon-sm"
            className="rounded-full"
            disabled={!canSend}
            aria-label={t('Send to chat')}
          >
            <ArrowUp className="size-4" />
          </Button>
        </div>
      </form>
      <div className="relative flex flex-wrap justify-center gap-2">
        {ideas.map((idea) => (
          <button
            key={idea.label}
            type="button"
            onClick={() => pickIdea(idea)}
            className="flex h-8 items-center gap-1.5 rounded-full border bg-panel px-3 text-sm text-gray-12 transition-colors duration-150 hover:bg-gray-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-gray-8/50"
          >
            <idea.icon className="size-3.5 text-gray-11" />
            {idea.label}
          </button>
        ))}
      </div>
    </section>
  );
}

export type AllItemsIdea = { label: string; prompt: string; icon: LucideIcon };
