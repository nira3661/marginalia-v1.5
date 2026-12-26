import { describe, expect, it } from "vitest";
import {
  SKIP_COMPRESS_BYTES,
  compressAudioFile,
  floatTo16BitPcm,
  shouldCompressAudio,
} from "./audio-compress";

describe("audio compression helpers", () => {
  it("always compresses lossless/uncompressed formats", () => {
    expect(shouldCompressAudio({ type: "audio/wav", name: "poem.wav", size: 500_000 })).toBe(true);
    expect(shouldCompressAudio({ type: "audio/flac", name: "song.flac", size: 1_000_000 })).toBe(true);
    expect(shouldCompressAudio({ type: "audio/aiff", name: "clip.aiff", size: 100_000 })).toBe(true);
  });

  it("skips small already-compressed tracks and compresses large ones", () => {
    expect(
      shouldCompressAudio({ type: "audio/mpeg", name: "tiny.mp3", size: SKIP_COMPRESS_BYTES }),
    ).toBe(false);
    expect(
      shouldCompressAudio({ type: "audio/mp4", name: "note.m4a", size: 1_500_000 }),
    ).toBe(false);
    expect(
      shouldCompressAudio({ type: "audio/mpeg", name: "big.mp3", size: SKIP_COMPRESS_BYTES + 1 }),
    ).toBe(true);
  });

  it("clamps float PCM samples into signed 16-bit integer range", () => {
    const pcm = floatTo16BitPcm(new Float32Array([-2, -1, 0, 1, 2]));
    expect(Array.from(pcm)).toEqual([-32768, -32768, 0, 32767, 32767]);
  });

  it("returns small already-compressed files untouched", async () => {
    const smallMp3 = new File([new Uint8Array(1024)], "track.mp3", { type: "audio/mpeg" });
    const result = await compressAudioFile(smallMp3);
    expect(result.compressed).toBe(false);
    expect(result.file).toBe(smallMp3);
    expect(result.originalBytes).toBe(1024);
    expect(result.finalBytes).toBe(1024);
  });
});
