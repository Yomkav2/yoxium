import { ArrowLeft, Disc, Music2, Play, User } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";
import { errorKey, ipc } from "../lib/ipc";
import { usePlayer } from "../lib/player";
import { useCoverModal } from "../lib/coverModal";
import type { ArtistProfile } from "../lib/types";
import { Cover } from "../components/Cover";
import { EmptyState, ErrorNote } from "../components/EmptyState";
import { ProviderBadge } from "../components/ProviderBadge";
import { CenteredSpinner } from "../components/Spinner";
import { TrackCollection } from "../components/TrackCollection";
import { cn } from "../lib/format";

export function ArtistPage() {
  const { t } = useTranslation();
  const { provider = "", id = "" } = useParams();
  const navigate = useNavigate();
  const playQueue = usePlayer((s) => s.playQueue);

  const [artist, setArtist] = useState<ArtistProfile | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("common.error");
  const [showFullDesc, setShowFullDesc] = useState(false);

  const load = useCallback(async () => {
    setPhase("loading");
    try {
      const data = await ipc<ArtistProfile>("get_artist_profile", { provider, id });
      setArtist(data);
      setPhase("ready");
    } catch (err) {
      setError(errorKey(err));
      setPhase("error");
    }
  }, [provider, id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handlePlayAll = () => {
    if (artist && artist.topTracks.length > 0) {
      playQueue(artist.topTracks, 0, artist.name);
    }
  };

  const chronologicalTracks = useMemo(() => {
    if (!artist) return [];
    const list = [...(artist.allTracks && artist.allTracks.length > 0 ? artist.allTracks : artist.topTracks)];
    return list.sort((a, b) => {
      const dateA = a.releaseDate ? new Date(a.releaseDate).getTime() : 0;
      const dateB = b.releaseDate ? new Date(b.releaseDate).getTime() : 0;
      if (dateA && dateB && dateA !== dateB) return dateB - dateA;
      return 0;
    });
  }, [artist]);

  const chronologicalAlbums = useMemo(() => {
    if (!artist?.albums) return [];
    return [...artist.albums].sort((a, b) => {
      const dateA = a.releaseDate ? new Date(a.releaseDate).getTime() : (a.year ? new Date(`${a.year}-01-01`).getTime() : 0);
      const dateB = b.releaseDate ? new Date(b.releaseDate).getTime() : (b.year ? new Date(`${b.year}-01-01`).getTime() : 0);
      if (dateA && dateB && dateA !== dateB) return dateB - dateA;
      if (b.year && a.year && b.year !== a.year) return b.year - a.year;
      return 0;
    });
  }, [artist]);

  if (phase === "loading") return <CenteredSpinner />;
  if (phase === "error") {
    return (
      <div className="p-6">
        <ErrorNote message={t(error)} onRetry={() => void load()} />
      </div>
    );
  }
  if (!artist) {
    return <EmptyState icon={User} title={t("common.notFound", "Artist not found")} />;
  }

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6 fade-in">
      {/* Back button */}
      <div>
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 rounded-lg bg-surface-2/80 hover:bg-surface-3 border border-white/10 px-3 py-1.5 text-xs font-semibold text-text-2 hover:text-white transition-colors"
          title={t("common.back", "Back")}
        >
          <ArrowLeft size={14} />
          <span>{t("common.back", "Back")}</span>
        </button>
      </div>

      {/* Artist Hero Header */}
      <header className="relative flex flex-col md:flex-row md:items-end gap-6 pb-2">
        <div className="relative shrink-0">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-3 rounded-full bg-accent/20 blur-2xl"
          />
          <button
            type="button"
            onClick={() => {
              if (artist.cover) {
                useCoverModal.getState().show(artist.cover);
              }
            }}
            title={t("menu.viewCover", "View photo")}
            className="group relative block h-32 w-32 sm:h-40 sm:w-40 overflow-hidden rounded-full border-2 border-white/10 shadow-[0_16px_40px_rgba(0,0,0,0.85)] cursor-pointer hover:scale-105 active:scale-95 transition-transform duration-200"
          >
            <Cover
              src={artist.cover}
              size={160}
              rounded="rounded-full"
              className="h-full w-full object-cover group-hover:brightness-110 transition-[filter]"
            />
          </button>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex items-center gap-2">
            <ProviderBadge provider={artist.provider} />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-3">
              {artist.provider === "yandex"
                ? "Yandex Music"
                : artist.provider === "deezer"
                  ? "Deezer"
                  : artist.provider === "ytmusic"
                    ? "YouTube Music"
                    : artist.provider === "spotify"
                      ? "Spotify"
                      : "SoundCloud"} Artist
            </span>
          </div>

          <h1 className="font-syncopate uppercase tracking-[0.08em] text-2xl sm:text-3xl md:text-5xl font-bold text-text-1 drop-shadow-[0_0_20px_rgba(225,45,45,0.3)] break-words min-w-0">
            {artist.name}
          </h1>

          {/* Stats & Genres */}
          <div className="flex flex-wrap items-center gap-3 text-xs text-text-2">
            {artist.tracksCount != null && (
              <span className="flex items-center gap-1.5">
                <Music2 size={14} className="text-text-3" />
                <span>{artist.tracksCount} {t("home.tracks")}</span>
              </span>
            )}
            {artist.albums.length > 0 && (
              <span className="flex items-center gap-1.5">
                <Disc size={14} className="text-text-3" />
                <span>{artist.albums.length} {t("albums.title", "Albums")}</span>
              </span>
            )}
            {artist.genres.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 ml-1">
                {artist.genres.slice(0, 4).map((g) => (
                  <span
                    key={g}
                    className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-text-2"
                  >
                    {g}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Bio / Description */}
          {artist.description && (
            <div className="mt-1 max-w-2xl text-xs md:text-sm text-text-3 leading-relaxed">
              <p className={cn(!showFullDesc && "line-clamp-2")}>{artist.description}</p>
              {artist.description.length > 140 && (
                <button
                  type="button"
                  onClick={() => setShowFullDesc((prev) => !prev)}
                  className="mt-1 text-xs text-text-2 hover:text-text-1 underline cursor-pointer"
                >
                  {showFullDesc ? t("common.showLess", "Show less") : t("common.showMore", "Read more")}
                </button>
              )}
            </div>
          )}

          {/* Action buttons: Play All */}
          {artist.topTracks.length > 0 && (
            <div className="mt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={handlePlayAll}
                className="group relative flex items-center gap-2.5 overflow-hidden rounded-full bg-gradient-to-b from-[#b81d1d] to-[#7f1111] px-6 py-2.5 text-sm font-semibold text-white shadow-[0_0_16px_rgba(225,45,45,0.45)] transition-all duration-200 hover:from-[#d12424] hover:to-[#991414] hover:shadow-[0_0_24px_rgba(225,45,45,0.65)] active:scale-95 after:pointer-events-none after:absolute after:inset-x-0 after:top-0 after:h-[35%] after:bg-gradient-to-b after:from-white/35 after:to-transparent"
              >
                <Play size={16} fill="currentColor" strokeWidth={0} className="translate-x-[1px]" />
                <span>{t("player.play")}</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Popular Tracks Section */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="font-syncopate uppercase tracking-wider text-base md:text-lg font-bold text-text-1">
            {t("artist.popularTracks", "Popular Tracks")}
          </h2>
        </div>

        {artist.topTracks.length > 0 ? (
          <TrackCollection
            tracks={artist.topTracks}
            showLiked
            onPlay={(idx) => playQueue(artist.topTracks, idx, `${artist.name} — Popular`)}
          />
        ) : (
          <EmptyState icon={Music2} title={t("artist.noTracks", "No popular tracks available")} />
        )}
      </section>

      {/* Discography / Albums Section */}
      {chronologicalAlbums.length > 0 && (
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-syncopate uppercase tracking-wider text-base md:text-lg font-bold text-text-1">
              {t("artist.discography", "Discography & Releases")}
            </h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
            {chronologicalAlbums.map((album) => {
              const targetRoute =
                artist.provider === "yandex"
                  ? `/playlist/yandex/album:${album.id}`
                  : `/playlist/soundcloud/${album.id}`;

              return (
                <button
                  key={`${artist.provider}-${album.id}`}
                  onClick={() => navigate(targetRoute)}
                  className="group flex w-full flex-col gap-3 rounded-xl glass-surface bg-surface-1 p-3 text-left raised transition-colors hover:bg-surface-2 cursor-pointer"
                >
                  <Cover src={album.cover} rounded="rounded-lg" className="aspect-square h-auto w-full" />
                  <span className="min-w-0">
                    <span className="font-syncopate uppercase tracking-wider block truncate text-xs md:text-sm font-semibold text-text-1 group-hover:text-accent transition-colors">
                      {album.title}
                    </span>
                    <span className="mt-0.5 flex items-center justify-between text-[12px] text-text-3">
                      <span>
                        {album.releaseDate
                          ? new Date(album.releaseDate).toLocaleDateString(undefined, { year: "numeric", month: "short" })
                          : album.year ?? (album.genre || "Release")}
                      </span>
                      {album.trackCount != null && (
                        <span>
                          {album.trackCount} {t("home.tracks")}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* All Tracks (Chronological, newest to oldest with release dates) */}
      {chronologicalTracks.length > 0 && (
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-syncopate uppercase tracking-wider text-base md:text-lg font-bold text-text-1">
              {t("artist.allTracks", "All Tracks (Newest First)")}
            </h2>
            <span className="text-xs text-text-3 tabular-nums">
              {chronologicalTracks.length} {t("home.tracks")}
            </span>
          </div>

          <TrackCollection
            tracks={chronologicalTracks}
            showLiked
            onPlay={(idx) =>
              playQueue(chronologicalTracks, idx, `${artist.name} — All Tracks`)
            }
          />
        </section>
      )}
    </div>
  );
}
