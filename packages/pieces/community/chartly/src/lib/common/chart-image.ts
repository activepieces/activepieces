export const chartImage = { toDataUrl };

function toDataUrl({ image, format }: { image: ArrayBuffer; format: string }): string {
  const mimeType = format === 'svg' ? 'image/svg+xml' : 'image/png';
  return `data:${mimeType};base64,${Buffer.from(image).toString('base64')}`;
}
