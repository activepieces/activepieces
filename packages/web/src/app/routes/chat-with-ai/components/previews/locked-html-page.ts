export const lockedHtmlPage = (html: string, title: string): string => {
  const safeTitle = escapeAttribute(title);
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src 'none'"><title>${safeTitle}</title><style>html,body{margin:0;height:100%}iframe{display:block;width:100%;height:100%;border:0;background:#fff}</style></head><body><iframe title="${safeTitle}" sandbox="" srcdoc="${escapeAttribute(
    html,
  )}"></iframe></body></html>`;
};

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
