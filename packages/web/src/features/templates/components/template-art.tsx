import { FlowTrigger } from '@activepieces/shared';
import { Workflow } from 'lucide-react';
import {
  MotionValue,
  motion,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import { memo, useId, useMemo, useRef } from 'react';

import { LogoPlate } from '@/components/custom/logo-plate';
import { useElementSize } from '@/hooks/use-element-size';
import { cn } from '@/lib/utils';

import { templateArt, TemplateArtStop } from '../lib/template-art';
import { TemplateSky } from '../lib/template-skies';

export const TemplateArt = memo(function TemplateArt({
  trigger,
  sky,
  logos,
  settle,
}: TemplateArtProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { width } = useElementSize(ref);
  const stops = useMemo(
    () => templateArt.route({ trigger, logos }),
    [trigger, logos],
  );

  return (
    <div
      ref={ref}
      aria-hidden
      data-theme="light"
      className="relative h-40 overflow-hidden rounded-lg"
    >
      <div
        data-testid="template-art-sky"
        className={cn('absolute inset-0', sky.flip && '-scale-x-100')}
        style={{
          backgroundImage: `url(${sky.image})`,
          backgroundSize: sky.size,
          backgroundPosition: sky.position,
        }}
      />
      {width > 0 && stops.length > 1 && (
        <FlightPath stops={stops} width={width} settle={settle} />
      )}
      {stops.map((stop) => (
        <ArtStop key={stop.key} stop={stop} settle={settle} />
      ))}
    </div>
  );
});

function FlightPath({
  stops,
  width,
  settle,
}: {
  stops: TemplateArtStop[];
  width: number;
  settle: MotionValue<number>;
}) {
  const reduced = useReducedMotion();
  const pathId = useId();
  const path = useTransform(settle, (lift) =>
    templateArt.flightPath({ stops, width, lift }),
  );
  return (
    <svg className="absolute inset-0 size-full">
      <motion.path
        id={pathId}
        d={path}
        fill="none"
        strokeWidth={1.6}
        strokeDasharray="4 5"
        strokeLinecap="round"
        className="stroke-gray-1"
      />
      {!reduced && (
        <g>
          <path
            d="M-7 -5 L8 0 L-7 5 L-4 0 Z"
            strokeWidth={0.8}
            strokeLinejoin="round"
            className="fill-gray-1 stroke-gray-11"
          />
          <animateMotion
            dur={PLANE_LOOP}
            repeatCount="indefinite"
            rotate="auto"
          >
            <mpath href={`#${pathId}`} />
          </animateMotion>
        </g>
      )}
    </svg>
  );
}

function ArtStop({
  stop,
  settle,
}: {
  stop: TemplateArtStop;
  settle: MotionValue<number>;
}) {
  const top = useTransform(settle, [0, 1], [stop.restY, stop.liftedY]);
  const labelOpacity = useTransform(settle, [LABEL_FADE_START, 1], [0, 1]);
  return (
    <motion.div
      className="absolute flex w-[30%] -translate-x-1/2 -translate-y-5 flex-col items-center gap-4"
      style={{ left: `${stop.x * 100}%`, top }}
    >
      <div className="relative">
        <CloudPuff />
        <LogoPlate
          src={stop.logoUrl}
          alt=""
          size="lg"
          className="relative rounded-lg"
          fallback={<Workflow className="size-4 text-gray-11" />}
        />
      </div>
      <motion.span
        style={{ opacity: labelOpacity }}
        className="max-w-full truncate rounded-full bg-gray-1 px-2 py-0.5 text-xs font-medium text-gray-12"
      >
        {stop.label}
      </motion.span>
    </motion.div>
  );
}

function CloudPuff() {
  return (
    <svg
      viewBox="0 0 80 32"
      className="absolute top-5 left-1/2 w-20 -translate-x-1/2 fill-gray-1 blur-[1.5px]"
    >
      <ellipse cx="40" cy="24" rx="34" ry="8" />
      <circle cx="24" cy="18" r="11" />
      <circle cx="42" cy="13" r="14" />
      <circle cx="58" cy="19" r="10" />
    </svg>
  );
}

const PLANE_LOOP = '6s';
const LABEL_FADE_START = 0.5;

type TemplateArtProps = {
  trigger: FlowTrigger | undefined;
  sky: TemplateSky;
  logos: ReadonlyMap<string, string>;
  settle: MotionValue<number>;
};
