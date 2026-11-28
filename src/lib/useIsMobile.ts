import { useEffect, useState } from "react";

export function useIsMobile(breakpoint = 768) {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === "undefined") return false;
    const isMobileUa = /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent);
    return window.innerWidth < breakpoint || isMobileUa;
  });

  useEffect(() => {
    const check = () => {
      const isMobileUa = /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent);
      setIsMobile(window.innerWidth < breakpoint || isMobileUa);
    };

    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, [breakpoint]);

  return isMobile;
}
