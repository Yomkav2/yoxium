import { Music2 } from "lucide-react";
import { useState } from "react";
import { cn } from "../lib/format";
import type { Track } from "../lib/types";
import { showTrackMenu } from "./ContextMenu";

interface CoverProps {
  src?: string | null;
  size?: number;
  rounded?: string;
  className?: string;
  track?: Track | null;
  onContextMenu?: (e: React.MouseEvent) => void;
}

export function Cover({
  src,
  size,
  rounded = "rounded-md",
  className,
  track,
  onContextMenu,
}: CoverProps) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const show = src && failedSource !== src;

  const handleContextMenu = (e: React.MouseEvent) => {
    if (onContextMenu) {
      onContextMenu(e);
    } else if (track) {
      e.preventDefault();
      e.stopPropagation();
      showTrackMenu(track, e.clientX, e.clientY);
    }
  };

  return (
    <div
      style={size ? { width: size, height: size } : undefined}
      onContextMenu={track || onContextMenu ? handleContextMenu : undefined}
      className={cn(
        "shrink-0 overflow-hidden bg-surface-2 grid place-items-center text-text-3",
        rounded,
        className,
      )}
    >
      {show ? (
        <img
          src={src}
          alt=""
          draggable={false}
          loading="lazy"
          decoding="async"
          onError={() => setFailedSource(src ?? null)}
          className="h-full w-full object-cover"
        />
      ) : (
        <Music2
          style={size ? { width: size * 0.42, height: size * 0.42 } : undefined}
          className={size ? undefined : "h-[42%] w-[42%]"}
          strokeWidth={1.6}
        />
      )}
    </div>
  );
}
