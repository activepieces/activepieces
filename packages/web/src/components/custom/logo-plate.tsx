import { VariantProps, cva } from 'class-variance-authority';
import React from 'react';

import { ImageWithFallback } from '@/components/custom/image-with-fallback';
import { useDocumentTheme } from '@/hooks/use-document-theme';
import { logoTint } from '@/lib/logo-tint';
import { cn } from '@/lib/utils';

const logoPlateVariants = cva(
  'flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-gray-1 text-gray-12',
  {
    variants: {
      size: {
        xxs: 'size-4',
        xs: 'size-6.25',
        sm: 'size-7.5',
        md: 'size-9',
        lg: 'size-10',
        xl: 'size-12',
        xxl: 'size-16',
      },
      border: {
        true: 'border border-solid',
      },
      tint: {
        true: 'transition-colors duration-300',
      },
    },
  },
);

const logoPlatePadding = cva('', {
  variants: {
    size: {
      xxs: 'p-px',
      xs: 'p-1.25',
      sm: 'p-1.25',
      md: 'p-1.75',
      lg: 'p-2',
      xl: 'p-3',
      xxl: 'p-4',
    },
  },
});

export const LogoPlate = React.memo(
  ({
    src,
    alt,
    title,
    size,
    border,
    className,
    innerClassName,
    imageClassName,
    fallback,
    tint,
  }: LogoPlateProps) => {
    const look = logoTint.useLogoTint({ src, enabled: tint === true });
    const darkPlate = useDocumentTheme() === 'dark' && !!look?.light;
    const tintColor = darkPlate ? null : look?.color;
    return (
      <span
        data-theme={darkPlate ? undefined : 'light'}
        title={title}
        className={cn(
          logoPlateVariants({ size, border, tint }),
          darkPlate && 'bg-gray-4',
          className,
        )}
        style={tintColor ? { backgroundColor: tintColor } : undefined}
      >
        {src ? (
          <ImageWithFallback
            src={src}
            alt={alt}
            className={cn(logoPlatePadding({ size }), innerClassName)}
            imageClassName={imageClassName}
            fallback={fallback}
          />
        ) : (
          fallback ?? (
            <span className="block h-full w-full animate-pulse rounded-md bg-gray-3" />
          )
        )}
      </span>
    );
  },
);

LogoPlate.displayName = 'LogoPlate';

export type LogoPlateProps = VariantProps<typeof logoPlateVariants> & {
  src?: string;
  alt?: string;
  title?: string;
  className?: string;
  innerClassName?: string;
  imageClassName?: string;
  fallback?: React.ReactNode;
};
