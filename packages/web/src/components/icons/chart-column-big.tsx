'use client';

import type { Variants } from 'motion/react';
import { motion, useAnimation } from 'motion/react';
import type { HTMLAttributes } from 'react';
import { forwardRef, useCallback, useImperativeHandle, useRef } from 'react';

import { cn } from '@/lib/utils';

export interface ChartColumnBigIconHandle {
  startAnimation: () => void;
  stopAnimation: () => void;
}

interface ChartColumnBigIconProps extends HTMLAttributes<HTMLDivElement> {
  size?: number;
}

const VARIANTS: Variants = {
  normal: {
    scaleY: 1,
  },
  animate: (index: number) => ({
    scaleY: [0, 1],
    transition: {
      delay: 0.1 + index * 0.1,
      duration: 0.3,
    },
  }),
};

const ChartColumnBigIcon = forwardRef<
  ChartColumnBigIconHandle,
  ChartColumnBigIconProps
>(({ onMouseEnter, onMouseLeave, className, size = 28, ...props }, ref) => {
  const controls = useAnimation();
  const isControlledRef = useRef(false);

  useImperativeHandle(ref, () => {
    isControlledRef.current = true;

    return {
      startAnimation: () => controls.start('animate'),
      stopAnimation: () => controls.start('normal'),
    };
  });

  const handleMouseEnter = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isControlledRef.current) {
        onMouseEnter?.(e);
      } else {
        controls.start('animate');
      }
    },
    [controls, onMouseEnter],
  );

  const handleMouseLeave = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isControlledRef.current) {
        onMouseLeave?.(e);
      } else {
        controls.start('normal');
      }
    },
    [controls, onMouseLeave],
  );

  return (
    <div
      className={cn(className)}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      {...props}
    >
      <svg
        fill="none"
        height={size}
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        viewBox="0 0 24 24"
        width={size}
        xmlns="http://www.w3.org/2000/svg"
      >
        <path d="M3 3v16a2 2 0 0 0 2 2h16" />
        <motion.rect
          animate={controls}
          custom={1}
          height="12"
          rx="1"
          style={{ originY: 1 }}
          variants={VARIANTS}
          width="4"
          x="15"
          y="5"
        />
        <motion.rect
          animate={controls}
          custom={0}
          height="9"
          rx="1"
          style={{ originY: 1 }}
          variants={VARIANTS}
          width="4"
          x="7"
          y="8"
        />
      </svg>
    </div>
  );
});

ChartColumnBigIcon.displayName = 'ChartColumnBigIcon';

export { ChartColumnBigIcon };
