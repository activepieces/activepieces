import { Template } from '@activepieces/shared';
import {
  MotionValue,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import { useEffect, useRef } from 'react';

import { cn } from '@/lib/utils';

import { TemplateSky } from '../lib/template-skies';

import { TemplateArtCard } from './template-art-card';

export function TemplateGalleryGrid({
  templates,
  limit,
  onNearEnd,
  revealProgress,
  ...cardProps
}: TemplateGalleryGridProps) {
  const reduced = useReducedMotion();
  const settled = useMotionValue(1);
  return (
    <div className={cn('relative', TEMPLATE_GALLERY_GRID)}>
      {templates
        .slice(0, limit)
        .map((template, index) =>
          index < PEEKING_CARDS && !reduced ? (
            <SettlingCard
              key={template.id}
              template={template}
              index={index}
              revealProgress={revealProgress}
              {...cardProps}
            />
          ) : (
            <GalleryCard
              key={template.id}
              template={template}
              settle={settled}
              {...cardProps}
            />
          ),
        )}
      {limit < templates.length && (
        <NearEnd key={limit} onReached={onNearEnd} />
      )}
    </div>
  );
}

function NearEnd({ onReached }: { onReached: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) onReached();
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [onReached]);
  return (
    <div
      ref={ref}
      aria-hidden
      className="pointer-events-none absolute inset-x-0 bottom-0 h-150 max-h-full"
    />
  );
}

function SettlingCard({
  index,
  revealProgress,
  ...cardProps
}: CardProps & { index: number; revealProgress: MotionValue<number> }) {
  const start = index * SETTLE_STAGGER;
  const settle = useTransform(
    revealProgress,
    [start, start + SETTLE_SPAN],
    [0, 1],
  );
  return <GalleryCard settle={settle} {...cardProps} />;
}

function GalleryCard({
  template,
  settle,
  skies,
  ...cardProps
}: CardProps & { settle: MotionValue<number> }) {
  const sky = skies.get(template.id);
  return (
    sky && (
      <TemplateArtCard
        template={template}
        sky={sky}
        settle={settle}
        {...cardProps}
      />
    )
  );
}

const PEEKING_CARDS = 3;
const SETTLE_STAGGER = 0.08;
const SETTLE_SPAN = 0.6;

export const TEMPLATE_GALLERY_GRID =
  'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3';

type CardProps = {
  template: Template;
  skies: ReadonlyMap<string, TemplateSky>;
  logos: ReadonlyMap<string, string>;
  onOpen: (template: Template) => void;
  onAskChat: (template: Template) => void;
};

type TemplateGalleryGridProps = Omit<CardProps, 'template'> & {
  templates: Template[];
  limit: number;
  onNearEnd: () => void;
  revealProgress: MotionValue<number>;
};
