import { useEffect, useRef } from "react";
import { useConfig } from "../lib/config";

interface Drop {
  x: number;
  y: number;
  length: number;
  speed: number;
  opacity: number;
}

interface Splash {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  opacity: number;
}

interface Snowflake {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  sway: number;
  swaySpeed: number;
  swayRadius: number;
  opacity: number;
}

interface Leaf {
  x: number;
  y: number;
  size: number;
  speedY: number;
  angle: number;
  angleSpeed: number;
  flip: number;
  flipSpeed: number;
  color: string;
  opacity: number;
}

const LEAF_COLORS = ["#d97706", "#ea580c", "#b91c1c", "#c2410c", "#eab308"];

export function RainBackdrop() {
  const weatherEffect = useConfig((s) => s.config.weatherEffect ?? "none");
  const weatherIntensity = useConfig((s) => s.config.weatherIntensity ?? 1.0);
  const profiles = useConfig((s) => s.config.weatherProfiles);
  const profileRef = useRef(profiles);
  profileRef.current = profiles;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (weatherEffect === "none") return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId: number | null = null;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", onResize);

    // --- Rain Setup ---
    const dropCount = Math.floor(80 * weatherIntensity);
    const drops: Drop[] = [];
    const splashes: Splash[] = [];
    if (weatherEffect === "rain") {
      for (let i = 0; i < dropCount; i++) {
        drops.push({
          x: Math.random() * width,
          y: Math.random() * height,
          length: 12 + Math.random() * 18,
          speed: (12 + Math.random() * 14) * weatherIntensity,
          opacity: 0.15 + Math.random() * 0.35,
        });
      }
    }

    // --- Snow Setup ---
    const snowCount = Math.floor(65 * weatherIntensity);
    const flakes: Snowflake[] = [];
    if (weatherEffect === "snow") {
      for (let i = 0; i < snowCount; i++) {
        flakes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          radius: 1.2 + Math.random() * 2.5,
          speedY: (0.7 + Math.random() * 1.5) * weatherIntensity,
          sway: Math.random() * Math.PI * 2,
          swaySpeed: 0.01 + Math.random() * 0.02,
          swayRadius: 0.8 + Math.random() * 1.6,
          opacity: 0.25 + Math.random() * 0.55,
        });
      }
    }

    // --- Leaves Setup ---
    const leafCount = Math.floor(30 * weatherIntensity);
    const leaves: Leaf[] = [];
    if (weatherEffect === "leaves") {
      for (let i = 0; i < leafCount; i++) {
        leaves.push({
          x: Math.random() * width,
          y: Math.random() * height,
          size: 7 + Math.random() * 7,
          speedY: (1.0 + Math.random() * 1.4) * weatherIntensity,
          angle: Math.random() * Math.PI * 2,
          angleSpeed: (Math.random() - 0.5) * 0.04,
          flip: Math.random() * Math.PI * 2,
          flipSpeed: 0.02 + Math.random() * 0.03,
          color: LEAF_COLORS[Math.floor(Math.random() * LEAF_COLORS.length)],
          opacity: 0.35 + Math.random() * 0.45,
        });
      }
    }

    const windAngle = 0.12;

    let isVisible = !document.hidden;
    const onVisibilityChange = () => {
      isVisible = !document.hidden;
      previousFrame = 0;
      if (isVisible && !animId) {
        animId = requestAnimationFrame(render);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    let previousFrame = 0;
    const render = (timestamp: number) => {
      const dt = previousFrame ? Math.min(3, (timestamp - previousFrame) / (1000 / 60)) : 1;
      previousFrame = timestamp;
      const profile = profileRef.current?.[weatherEffect as "rain" | "snow" | "leaves"];
      const size = Math.min(3, Math.max(0.3, profile?.size ?? 1));
      const thickness = Math.min(3, Math.max(0.3, profile?.width ?? 1));
      const speed = Math.min(3, Math.max(0.3, profile?.speed ?? 1));
      const color = profile?.color && /^#[0-9a-f]{6}$/i.test(profile.color) ? profile.color : undefined;
      if (!isVisible) {
        animId = null;
        return;
      }

      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, width, height);

      if (weatherEffect === "rain") {
        ctx.lineWidth = 1.2 * thickness;
        ctx.lineCap = "round";

        for (let i = 0; i < drops.length; i++) {
          const d = drops[i];
          ctx.strokeStyle = color ?? "#dcebff";
          ctx.globalAlpha = d.opacity * 0.45;
          ctx.beginPath();
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x + d.length * size * windAngle, d.y + d.length * size);
          ctx.stroke();

          d.x += d.speed * windAngle * speed * dt;
          d.y += d.speed * speed * dt;

          if (d.y >= height) {
            if (Math.random() < 0.4) {
              splashes.push({
                x: d.x,
                y: height - Math.random() * 6,
                radius: 1,
                maxRadius: 3 + Math.random() * 5,
                opacity: 0.35,
              });
            }
            d.y = -d.length;
            d.x = Math.random() * width;
          }
        }

        for (let j = splashes.length - 1; j >= 0; j--) {
          const s = splashes[j];
          ctx.strokeStyle = color ?? "#dcebff";
          ctx.globalAlpha = s.opacity * 0.35;
          ctx.beginPath();
          ctx.ellipse(s.x, s.y, s.radius * 1.5, s.radius * 0.6, 0, 0, Math.PI * 2);
          ctx.stroke();

          s.radius += 0.45 * dt;
          s.opacity -= 0.025 * dt;

          if (s.opacity <= 0 || s.radius >= s.maxRadius) {
            splashes.splice(j, 1);
          }
        }
      } else if (weatherEffect === "snow") {
        for (let i = 0; i < flakes.length; i++) {
          const f = flakes[i];
          ctx.fillStyle = color ?? "#ffffff";
          ctx.globalAlpha = f.opacity;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.radius * size, 0, Math.PI * 2);
          ctx.fill();

          f.sway += f.swaySpeed * dt;
          f.x += Math.sin(f.sway) * f.swayRadius * dt;
          f.y += f.speedY * speed * dt;

          if (f.y >= height + 5) {
            f.y = -5;
            f.x = Math.random() * width;
          }
          if (f.x > width + 5) f.x = -5;
          else if (f.x < -5) f.x = width + 5;
        }
      } else if (weatherEffect === "leaves") {
        for (let i = 0; i < leaves.length; i++) {
          const l = leaves[i];
          l.angle += l.angleSpeed * dt;
          l.flip += l.flipSpeed * dt;
          l.x += (Math.sin(l.angle) * 1.4 + 0.6) * dt;
          l.y += l.speedY * speed * dt;

          ctx.save();
          ctx.translate(l.x, l.y);
          ctx.rotate(l.angle);
          ctx.scale(Math.cos(l.flip) * size * thickness, size);
          ctx.fillStyle = color ?? l.color;
          ctx.globalAlpha = l.opacity;

          ctx.beginPath();
          ctx.moveTo(0, -l.size);
          ctx.quadraticCurveTo(l.size * 0.8, 0, 0, l.size);
          ctx.quadraticCurveTo(-l.size * 0.8, 0, 0, -l.size);
          ctx.fill();

          ctx.restore();

          if (l.y >= height + 15) {
            l.y = -15;
            l.x = Math.random() * width;
          }
          if (l.x > width + 15) l.x = -15;
          else if (l.x < -15) l.x = width + 15;
        }
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      if (animId) cancelAnimationFrame(animId);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [weatherEffect, weatherIntensity]);

  if (weatherEffect === "none") return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="pointer-events-none fixed inset-0 z-0 h-full w-full select-none"
    />
  );
}
