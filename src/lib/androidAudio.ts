import { inTauri, ipc } from './ipc';
import type { Track } from './types';
export const isAndroid = inTauri && /android/i.test(navigator.userAgent);

/** Native Android playback keeps decoding and the system session alive off screen. */
export class AndroidAudio extends EventTarget {
  preload = 'auto'; crossOrigin: string | null = null;
  src = ''; paused = true; ended = false; duration = NaN;
  readyState = 0; networkState = 0; error: MediaError | null = null;
  private position = 0; private level = 1; private silent = false;
  private loadedSource = '';
  private pending: { resolve: () => void; reject: (error: Error) => void } | null = null;
  private chain = Promise.resolve();
  constructor() {
    super();
    window.addEventListener('yoxium-android-audio', ((event: CustomEvent) => {
      const s = event.detail;
      if (!s || s.url !== this.src) return; // Ignore callbacks from a replaced track.
      const wasPaused = this.paused;
      this.position = Math.max(0, s.positionMs / 1000);
      if (s.durationMs > 0 && this.duration !== s.durationMs / 1000) {
        this.duration = s.durationMs / 1000;
        this.dispatchEvent(new Event('durationchange'));
      }
      this.ended = Boolean(s.ended);
      this.paused = typeof s.paused === "boolean" ? s.paused : !s.playing;
      this.readyState = s.ready ? 4 : 1;
      if (s.error) {
        this.error = { code: 2, message: s.error } as MediaError;
        this.pending?.reject(new Error('audio_error')); this.pending = null;
        this.dispatchEvent(new Event('error'));
      } else if (s.ready) {
        this.pending?.resolve(); this.pending = null;
      }
      if (wasPaused !== this.paused) this.dispatchEvent(new Event(this.paused ? 'pause' : 'play'));
      this.dispatchEvent(new Event('timeupdate'));
      if (s.event === 'ended') this.dispatchEvent(new Event('ended'));
    }) as EventListener);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void this.send({ action: 'state' }).catch(() => {});
    });
  }
  private send(command: Record<string, unknown>): Promise<void> {
    const run = this.chain.catch(() => {}).then(() => ipc<void>('android_audio_command', { command: JSON.stringify(command) }));
    this.chain = run.catch(() => {}); return run;
  }
  get currentTime() { return this.position; }
  set currentTime(value: number) { this.position = Math.max(0, value); void this.send({action:'seek', positionMs:this.position * 1000}).catch(() => {}); }
  get volume() { return this.level; }
  set volume(value: number) { this.level = value; void this.send({action:'volume', value:this.silent ? 0 : value}).catch(() => {}); }
  get muted() { return this.silent; }
  set muted(value: boolean) { this.silent = value; void this.send({action:'volume', value:value ? 0 : this.level}).catch(() => {}); }
  async play(): Promise<void> {
    this.error = null; this.ended = false;
    const ready = new Promise<void>((resolve, reject) => { this.pending?.reject(new Error('playback_replaced')); this.pending = {resolve,reject}; });
    try {
      if (this.loadedSource !== this.src) {
        this.loadedSource = this.src;
        await this.send({action:'load', url:this.src, volume:this.silent ? 0 : this.level});
      } else await this.send({action:'play'});
    } catch (error) { this.pending?.reject(error as Error); this.pending = null; }
    return ready;
  }
  pause() { void this.send({action:'pause'}).catch(() => {}); }
  removeAttribute(name: string) { if (name === 'src') this.src = ''; }
  load() {
    this.pending?.reject(new Error('playback_replaced')); this.pending = null;
    this.loadedSource = ''; this.position = 0; this.duration = NaN;
    this.error = null; this.paused = true; this.readyState = 0;
    void this.send({action:'stop'}).catch(() => {});
  }
  metadata(track: Track, liked: boolean) {
    void this.send({action:'metadata', title:track.title, artist:track.artist, cover:track.cover || '', id:`${track.provider}:${track.id}`, liked}).catch(() => {});
  }
  setRepeatOne(enabled: boolean) { void this.send({action:'repeat', enabled}).catch(() => {}); }
}
