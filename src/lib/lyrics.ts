import { useEffect, useState } from "react";
import { ipc } from "./ipc";
import { useConfig } from "./config";
import { createLyricsLoader } from "./lyricsData";
import type { Lyrics, Track } from "./types";

const loader = createLyricsLoader((track) => ipc<Lyrics | null>("get_lyrics", { track }));
let account: string | null | undefined;
function refreshAccount() {
  const next = useConfig.getState().config.yandexToken;
  if (next !== account) { account = next; loader.clear(); }
}
interface LyricsState { loading: boolean; lyrics: Lyrics | null }

export function getLyricsForTrack(track: Track | null): Promise<Lyrics | null> {
  refreshAccount();
  return track ? loader.get(track) : Promise.resolve(null);
}

export function useLyrics(track: Track | null): LyricsState {
  const key = track ? `${track.provider}:${track.id}` : "";
  const token = useConfig((state) => state.config.yandexToken);
  const [state, setState] = useState<LyricsState & { key: string; token: typeof token }>({ loading: false, lyrics: null, key: "", token });
  useEffect(() => {
    refreshAccount();
    if (!track) { setState({ loading: false, lyrics: null, key, token }); return; }
    const cached = loader.read(track);
    if (cached !== undefined) { setState({ loading: false, lyrics: cached, key, token }); return; }
    let alive = true;
    setState({ loading: true, lyrics: null, key, token });
    getLyricsForTrack(track).then((lyrics) => {
      if (alive) setState({ loading: false, lyrics, key, token });
    });
    return () => { alive = false; };
  }, [key, track, token]);
  return state.key === key && state.token === token ? state : { loading: Boolean(track), lyrics: null };
}
