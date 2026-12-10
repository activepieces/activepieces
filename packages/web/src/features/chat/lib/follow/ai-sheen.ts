function play({ id, elements }: { id: string; elements: Element[] }): boolean {
  const hosts = elements.filter(
    (element): element is HTMLElement =>
      element instanceof HTMLElement && element.getClientRects().length > 0,
  );
  if (hosts.length === 0 || hosts.every((host) => played.get(host) === id)) {
    return false;
  }
  hosts.forEach((host) => {
    played.set(host, id);
    highlight(host);
  });
  return true;
}

function highlight(host: HTMLElement): void {
  host.querySelector(`:scope > .${OVERLAY_CLASS}`)?.remove();
  const overlay = document.createElement('span');
  overlay.className = OVERLAY_CLASS;
  overlay.setAttribute('aria-hidden', 'true');
  host.append(overlay);
  const fade = overlay.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: FADE_MS,
    easing: EASE_OUT,
    fill: 'both',
  });
  const remove = () => overlay.remove();
  fade.onfinish = remove;
  fade.oncancel = remove;
}

const OVERLAY_CLASS = 'ap-ai-highlight';
const FADE_MS = 1000;
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
const played = new WeakMap<HTMLElement, string>();

export const aiSheen = {
  play,
};
