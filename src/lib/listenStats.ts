export interface TrackStat { title: string; artist: string; provider: string; cover?: string | null; seconds: number }
export interface ListenStats { days: Record<string, number>; tracks: Record<string, TrackStat>; contexts: Record<string, number> }
const positive = (value: number) => Number.isFinite(value) ? Math.max(0, value) : 0;
export function listeningTotal(stats: ListenStats) { return Object.values(stats.days).reduce((sum, value) => sum + positive(value), 0); }
/** Preserve all sources in the total, even when only the top five are shown. */
export function listeningSources(stats: ListenStats, limit = 5): [string, number][] {
  const all = Object.entries(stats.contexts).map(([name, seconds]): [string, number] => [name, positive(seconds)]).filter(([, seconds]) => seconds > 0).sort((a, b) => b[1] - a[1]);
  const remainder = all.slice(limit).reduce((sum, [, seconds]) => sum + seconds, 0);
  const unattributed = Math.max(0, listeningTotal(stats) - all.reduce((sum, [, seconds]) => sum + seconds, 0));
  const top = all.slice(0, limit);
  if (remainder + unattributed > 0) top.push(['__other__', remainder + unattributed]);
  return top;
}
