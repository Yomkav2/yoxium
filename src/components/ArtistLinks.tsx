import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { User } from "lucide-react";
import type { Track, ArtistRef } from "../lib/types";
import { cn } from "../lib/format";
import { ipc } from "../lib/ipc";

interface ArtistLinksProps {
  track: Track;
  className?: string;
  albumSuffix?: boolean;
  onNavigate?: () => void;
}

export function ArtistLinks({ track, className, albumSuffix = false, onNavigate }: ArtistLinksProps) {
  const navigate = useNavigate();
  const [showPicker, setShowPicker] = useState(false);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Normalize artists list
  const artists: ArtistRef[] =
    track.artists && track.artists.length > 0
      ? track.artists
      : track.artist
          .split(/,\s*|\s+feat\.\s+|\s+ft\.\s+|\s+&\s+/i)
          .filter(Boolean)
          .map((name, i) => ({
            name: name.trim(),
            id: i === 0 ? (track.artistId ?? undefined) : undefined,
          }));

  const hasMultiple = artists.length > 1;

  useEffect(() => {
    return () => {
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
    };
  }, []);

  const handleMouseEnter = () => {
    if (!hasMultiple) return;
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => {
      setShowPicker(true);
    }, 200);
  };

  const handleMouseLeave = () => {
    if (hoverTimer.current) {
      clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
    setShowPicker(false);
  };

  const goToArtist = async (e: React.MouseEvent, artist: ArtistRef) => {
    if (hoverTimer.current) {
      clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
    e.stopPropagation();
    setShowPicker(false);
    onNavigate?.();
    if (artist.id) {
      navigate(`/artist/${track.provider}/${artist.id}`);
      return;
    }
    if (track.artistId && artists[0]?.name === artist.name) {
      navigate(`/artist/${track.provider}/${track.artistId}`);
      return;
    }
    if (artist.name) {
      try {
        const searchResults = await ipc<any>("search", { query: artist.name, provider: track.provider });
        const artistsList = searchResults?.artists ?? [];
        if (Array.isArray(artistsList) && artistsList.length > 0) {
          const match = artistsList.find((a: any) => a.name?.toLowerCase() === artist.name.toLowerCase()) || artistsList[0];
          if (match?.id) {
            navigate(`/artist/${track.provider}/${match.id}`);
            return;
          }
        }
      } catch {
        // Fallback to search
      }
      navigate(`/search?q=${encodeURIComponent(artist.name)}`);
    }
  };

  return (
    <span
      className={cn("relative inline-flex items-center gap-1", className)}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <span className="truncate">
        {artists.map((a, i) => {
          const hasLink = Boolean(a.id || (i === 0 && track.artistId) || a.name);
          return (
            <span key={`${a.name}-${i}`}>
              {i > 0 && <span className="text-text-3">, </span>}
              {hasLink ? (
                <button
                  type="button"
                  onClick={(e) => goToArtist(e, a)}
                  className="cursor-pointer hover:text-text-1 hover:underline text-left inline p-0 bg-transparent border-0 font-inherit"
                >
                  {a.name}
                </button>
              ) : (
                <span>{a.name}</span>
              )}
            </span>
          );
        })}
        {albumSuffix && track.album && (
          <span className="text-text-3"> — {track.album}</span>
        )}
      </span>

      {/* Hover picker if multiple artists */}
      {hasMultiple && showPicker && (
        <span
          className="absolute left-0 bottom-full z-50 mb-1 flex min-w-[160px] max-w-[260px] flex-col rounded-xl border border-white/10 floating-surface p-1.5 shadow-2xl animate-in fade-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-text-3">
            Artists
          </span>
          {artists.map((a, i) => (
            <button
              key={`${a.name}-pop-${i}`}
              type="button"
              onClick={(e) => goToArtist(e, a)}
              className={cn(
                "flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors",
                a.id || (i === 0 && track.artistId)
                  ? "cursor-pointer text-text-1 hover:bg-white/10 hover:text-white"
                  : "cursor-default text-text-3"
              )}
            >
              <User size={13} className="shrink-0 text-text-3" />
              <span className="truncate font-medium">{a.name}</span>
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
