export const pageWidth = {
  full: 'w-full',
  band: 'w-full max-w-page-band',
} as const;

export type PageWidth = keyof typeof pageWidth;
