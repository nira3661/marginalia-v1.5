import { describe, expect, it } from "vitest";

import { MAX_AUDIO_BYTES, MAX_AUDIO_MB, MAX_COVER_BYTES, isValidAudioUrl, resolveMusicSrc } from "./music";

describe("uploaded archive media", () => {
  it("keeps music and recitation uploads within the 15 MB per-piece limit", () => {
    expect(MAX_AUDIO_MB).toBe(15);
    expect(MAX_AUDIO_BYTES).toBe(15 * 1024 * 1024);
  });

  it("keeps cover artwork within the 10 MB bucket limit", () => {
    expect(MAX_COVER_BYTES).toBe(10 * 1024 * 1024);
  });

  it("accepts only complete HTTP audio links", () => {
    expect(isValidAudioUrl("https://audio.example/poem.mp3")).toBe(true);
    expect(isValidAudioUrl("ftp://audio.example/poem.mp3")).toBe(false);
    expect(isValidAudioUrl("not a link")).toBe(false);
  });

  it("prefers direct CDN/external URLs when available and falls back to local /uploads paths", async () => {
    const cdnSrc = await resolveMusicSrc({
      music_storage_path: "user-1/track.mp3",
      music_url: "https://cdn.example.com/music/user-1/track.mp3",
    });
    expect(cdnSrc).toBe("https://cdn.example.com/music/user-1/track.mp3");

    const localSrc = await resolveMusicSrc({
      music_storage_path: "user-1/track.mp3",
      music_url: null,
    });
    expect(localSrc).toContain("/uploads/music/user-1/track.mp3");
  });
});
