import { expect, test } from "bun:test";
import { registerTrackReveal, revealTrack } from "../src/lib/trackReveal";

test("finds the open collection by provider identity and unregisters on unmount", () => {
  const revealed: string[] = [];
  const offYandex = registerTrackReveal((key) => {
    if (key !== "yandex:42") return false;
    revealed.push(key); return true;
  });
  const offSoundcloud = registerTrackReveal((key) => {
    if (key !== "soundcloud:42") return false;
    revealed.push(key); return true;
  });
  try {
    expect(revealTrack("local:42")).toBe(false);
    expect(revealTrack("soundcloud:42")).toBe(true);
    expect(revealed).toEqual(["soundcloud:42"]);
    offSoundcloud();
    expect(revealTrack("soundcloud:42")).toBe(false);
    expect(revealTrack("yandex:42")).toBe(true);
  } finally { offYandex(); offSoundcloud(); }
});
