export const chartImage = { toDataUrl, assertRendered };

function toDataUrl({ image, format }: { image: ArrayBuffer; format: string }): string {
  const mimeType = format === 'svg' ? 'image/svg+xml' : 'image/png';
  return `data:${mimeType};base64,${Buffer.from(image).toString('base64')}`;
}

function assertRendered(image: ArrayBuffer): void {
  const content = Buffer.from(image);
  if (isBlankPng(content) || isUnavailableNotice(content)) {
    throw new Error('Chartly could not draw the chart and sent a blank image. Please try again later.');
  }
}

function isBlankPng(content: Buffer): boolean {
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return (
    content.length >= 24 &&
    content.subarray(0, pngSignature.length).equals(pngSignature) &&
    content.readUInt32BE(16) === 1 &&
    content.readUInt32BE(20) === 1
  );
}

function isUnavailableNotice(content: Buffer): boolean {
  return content.includes('Chart rendering temporarily unavailable');
}
