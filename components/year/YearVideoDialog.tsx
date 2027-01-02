'use client';

import { useEffect, useState } from 'react';
import PopupPanel from '@/components/PopupPanel';
import { loadStoryArt } from '@/lib/year-story';
import { canSaveVideo, makeStoryVideo } from '@/lib/year-video';
import type { YearReview } from '@/lib/year-review';

/** Sends a file to the phone's share sheet, or downloads it where there isn't one */
export async function shareFile(file: File, title: string) {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return; } catch (err) {
      if ((err as Error)?.name === 'AbortError') return; // they closed the share sheet
    }
  }
  saveFile(file);
}
export function saveFile(file: File) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
export const storyFileName = (r: YearReview, ext: string) => `${r.club.short}-${r.year}.${ext}`.replace(/[^a-z0-9.-]+/gi, '-').toLowerCase();

/** "Save as a video": makes the story into an MP4 on this device, then shares or saves it */
export default function YearVideoDialog({ review, onClose }: { review: YearReview; onClose: () => void }) {
  const [done, setDone] = useState(0);
  const [video, setVideo] = useState<{ file: File; url: string } | null>(null);
  const [problem, setProblem] = useState<'browser' | 'failed' | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    const stop = new AbortController();
    let url = '';
    void (async () => {
      try {
        if (!(await canSaveVideo())) { if (!stop.signal.aborted) setProblem('browser'); return; }
        const art = await loadStoryArt(review);
        const blob = await makeStoryVideo(art, p => { if (!stop.signal.aborted) setDone(p); }, stop.signal);
        if (stop.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setVideo({ file: new File([blob], storyFileName(review, 'mp4'), { type: 'video/mp4' }), url });
      } catch (err) {
        if (stop.signal.aborted) return;
        console.error('year video', err);
        setProblem('failed');
      }
    })();
    return () => { stop.abort(); if (url) URL.revokeObjectURL(url); };
  }, [review, tries]);

  const title = `${review.club.name}, ${review.year}`;
  return (
    <div className="yv-back">
      <PopupPanel onClose={onClose} label="Save as a video" className="yv-panel">
        <div className="yv-screen">
          {video && <video src={video.url} playsInline muted loop autoPlay controls aria-label={`${title} as a video`} />}
        </div>
        <div className="yv-side">
          <h2>Your {review.year} as a video</h2>
          {problem === 'browser' ? (
            <p role="alert">This browser can&apos;t make videos. Open this page in Chrome or Safari on a recent phone or computer and try again.</p>
          ) : problem === 'failed' ? (
            <p role="alert">The video didn&apos;t finish. Close other apps or tabs and try again.</p>
          ) : video ? (
            <p role="status">Tall like a phone screen, so it fits stories, Reels and TikTok. There is no sound: add a song when you post it.</p>
          ) : (
            <>
              <p>Making your video on this device. Keep this page open, it can take a minute or two.</p>
              <div className="yv-bar" role="progressbar" aria-label="Making the video" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(done * 100)}><i style={{ transform: `scaleX(${done})` }} /></div>
            </>
          )}
          <div className="yv-acts">
            {video && <button type="button" data-view-ok className="btn btn-primary" onClick={() => void shareFile(video.file, title)}>Share video</button>}
            {video && <button type="button" data-view-ok className="btn btn-secondary" onClick={() => saveFile(video.file)}>Save to this device</button>}
            {problem === 'failed' && <button type="button" data-view-ok className="btn btn-primary" onClick={() => { setProblem(null); setDone(0); setTries(n => n + 1); }}>Try again</button>}
            <button type="button" data-view-ok className="btn btn-secondary" onClick={onClose}>{video || problem ? 'Close' : 'Cancel'}</button>
          </div>
        </div>
      </PopupPanel>
    </div>
  );
}
