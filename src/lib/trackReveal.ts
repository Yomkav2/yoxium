type RevealHandler = (key: string) => boolean;
const handlers = new Set<RevealHandler>();

export function registerTrackReveal(handler: RevealHandler) {
  handlers.add(handler);
  return () => { handlers.delete(handler); };
}

/** Reveal in an already open collection; callers can fall back to the queue. */
export function revealTrack(key: string) {
  for (const handler of handlers) if (handler(key)) return true;
  return false;
}
