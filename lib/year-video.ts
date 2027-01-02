'use client';

// Saves the Year in review as an MP4, in the visitor's own browser: every frame is drawn by
// lib/year-story.ts and encoded with WebCodecs, so nothing is uploaded and there is no video service.
// H.264, because that is what Instagram, Facebook, TikTok and WhatsApp all take. No sound: people add a
// song when they post it.
import { drawStoryAt, STORY_H, STORY_W, storyLength, type StoryArt } from '@/lib/year-story';

export const VIDEO_FPS = 30;
const BITRATE = 5_000_000;
const SIZE = { width: STORY_W, height: STORY_H, bitrate: BITRATE };

/** False on browsers without WebCodecs H.264 (Firefox on Android, old phones) */
export async function canSaveVideo(size: { width: number; height: number; bitrate: number } = SIZE): Promise<boolean> {
  if (typeof window === 'undefined' || !('VideoEncoder' in window)) return false;
  const { canEncodeVideo } = await import('mediabunny');
  return canEncodeVideo('avc', size).catch(() => false);
}

export async function makeStoryVideo(art: StoryArt, onProgress: (done: number) => void, signal: AbortSignal): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = STORY_W;
  canvas.height = STORY_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  return encodeCanvas(canvas, storyLength(art), t => drawStoryAt(ctx, art, t), BITRATE, onProgress, signal);
}

/** Records `seconds` of a canvas as an H.264 MP4, calling `draw(t)` before each frame. Everything stays on this device. */
export async function encodeCanvas(canvas: HTMLCanvasElement, seconds: number, draw: (t: number) => void, bitrate: number,
  onProgress: (done: number) => void, signal: AbortSignal): Promise<Blob> {
  const { BufferTarget, CanvasSource, Mp4OutputFormat, Output } = await import('mediabunny');
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const source = new CanvasSource(canvas, { codec: 'avc', bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: VIDEO_FPS });
  try {
    await output.start();
    const frames = Math.round(seconds * VIDEO_FPS);
    let breath = performance.now();
    for (let n = 0; n < frames; n++) {
      signal.throwIfAborted();
      draw(n / VIDEO_FPS);
      await source.add(n / VIDEO_FPS, 1 / VIDEO_FPS); // waits when the encoder is behind
      if (performance.now() - breath > 60) {
        onProgress(n / frames);
        await new Promise(r => setTimeout(r)); // lets the progress bar and the Close button work
        breath = performance.now();
      }
    }
    await output.finalize();
  } catch (err) {
    await output.cancel().catch(() => {});
    throw err;
  }
  if (!target.buffer) throw new Error('no video');
  onProgress(1);
  return new Blob([target.buffer], { type: 'video/mp4' });
}
