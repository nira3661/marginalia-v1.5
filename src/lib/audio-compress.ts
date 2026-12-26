export const MAX_RAW_AUDIO_BYTES = 50 * 1024 * 1024;
export const MAX_RAW_AUDIO_MB = 50;
export const TARGET_AUDIO_BITRATE_KBPS = 128;
export const SKIP_COMPRESS_BYTES = 2.5 * 1024 * 1024;

const ALREADY_COMPRESSED_MIME_TYPES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/aac",
  "audio/ogg",
  "audio/opus",
  "audio/webm",
]);

const COMPRESSED_EXTENSIONS = new Set(["mp3", "m4a", "aac", "ogg", "opus", "webm"]);

const MP3_FRAME_SIZE = 1152;
const YIELD_EVERY_BLOCKS = 40;

export interface AudioCompressionResult {
  file: File;
  compressed: boolean;
  originalBytes: number;
  finalBytes: number;
}

export interface CompressAudioOptions {
  bitrateKbps?: number;
  onProgress?: (percent: number) => void;
}

function getFileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function replaceExtension(name: string, ext: string): string {
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  return `${base}.${ext}`;
}

export function formatFileSizeMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Determines whether a selected audio file should be transcoded to MP3 in the browser:
 * - Always compress lossless/uncompressed formats (wav, flac, aiff, etc.).
 * - Skip already-compressed files (mp3, m4a, ogg, opus, aac, webm) at or below 2.5 MB.
 */
export function shouldCompressAudio(file: Pick<File, "type" | "name" | "size">): boolean {
  const mime = file.type.trim().toLowerCase();
  const ext = getFileExtension(file.name);
  const isAlreadyCompressed =
    ALREADY_COMPRESSED_MIME_TYPES.has(mime) || COMPRESSED_EXTENSIONS.has(ext);

  if (!isAlreadyCompressed) return true;
  return file.size > SKIP_COMPRESS_BYTES;
}

export function floatTo16BitPcm(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const sample = samples[i] ?? 0;
    const clamped = sample < -1 ? -1 : sample > 1 ? 1 : sample;
    out[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
  }
  return out;
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const win = window as Window & { webkitAudioContext?: typeof AudioContext };
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

/**
 * Compresses audio files directly in the browser to 128 kbps MP3 using
 * Web Audio decoding + lazy-loaded `@breezystack/lamejs`.
 * Falls back to the original file if compression isn't supported, fails, or increases size.
 */
export async function compressAudioFile(
  file: File,
  options: CompressAudioOptions = {},
): Promise<AudioCompressionResult> {
  const originalBytes = file.size;
  if (!shouldCompressAudio(file)) {
    return { file, compressed: false, originalBytes, finalBytes: originalBytes };
  }

  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) {
    return { file, compressed: false, originalBytes, finalBytes: originalBytes };
  }

  const bitrateKbps = options.bitrateKbps ?? TARGET_AUDIO_BITRATE_KBPS;
  const onProgress = options.onProgress;
  let audioCtx: AudioContext | null = null;

  try {
    onProgress?.(0);
    const arrayBuffer = await file.arrayBuffer();
    audioCtx = new AudioCtx();
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

    const channels = audioBuffer.numberOfChannels >= 2 ? 2 : 1;
    const leftPcm = floatTo16BitPcm(audioBuffer.getChannelData(0));
    const rightPcm = channels === 2 ? floatTo16BitPcm(audioBuffer.getChannelData(1)) : null;

    const lamejs = await import("@breezystack/lamejs");
    const encoder = new lamejs.Mp3Encoder(channels, audioBuffer.sampleRate, bitrateKbps);
    const chunks: Uint8Array<ArrayBuffer>[] = [];

    const totalSamples = leftPcm.length;
    let blockCount = 0;

    for (let i = 0; i < totalSamples; i += MP3_FRAME_SIZE) {
      const leftChunk = leftPcm.subarray(i, i + MP3_FRAME_SIZE);
      const mp3Buf = rightPcm
        ? encoder.encodeBuffer(leftChunk, rightPcm.subarray(i, i + MP3_FRAME_SIZE))
        : encoder.encodeBuffer(leftChunk);

      if (mp3Buf.length > 0) {
        chunks.push(new Uint8Array(mp3Buf));
      }

      blockCount += 1;
      if (blockCount % YIELD_EVERY_BLOCKS === 0) {
        if (onProgress && totalSamples > 0) {
          onProgress(Math.min(99, Math.round(((i + MP3_FRAME_SIZE) / totalSamples) * 100)));
        }
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }

    const flushed = encoder.flush();
    if (flushed.length > 0) {
      chunks.push(new Uint8Array(flushed));
    }

    const blob = new Blob(chunks, { type: "audio/mpeg" });
    onProgress?.(100);

    // Never replace a file with a larger output.
    if (blob.size <= 0 || blob.size >= originalBytes) {
      return { file, compressed: false, originalBytes, finalBytes: originalBytes };
    }

    const compressedFile = new File([blob], replaceExtension(file.name, "mp3"), {
      type: "audio/mpeg",
      lastModified: file.lastModified,
    });

    return {
      file: compressedFile,
      compressed: true,
      originalBytes,
      finalBytes: compressedFile.size,
    };
  } catch {
    return { file, compressed: false, originalBytes, finalBytes: originalBytes };
  } finally {
    if (audioCtx && audioCtx.state !== "closed") {
      await audioCtx.close().catch(() => {});
    }
  }
}
