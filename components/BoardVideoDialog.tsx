'use client';

import { useEffect, useState } from 'react';
import PopupPanel from '@/components/PopupPanel';
import { saveFile, shareFile } from '@/components/year/YearVideoDialog';
import { VIDEO_SIZES, canSaveBoardVideo, makeBoardVideo, type BoardVideoArt, type VideoCamera, type VideoShape } from '@/lib/tactics-video';
import '@/components/year/year.css';

/** "Save as video" on the tactics board: makes the move into an MP4 on this device, then shares or saves it. Nothing is uploaded. */
const SHAPES: [VideoShape, string][] = [['wide', 'Landscape'], ['feed', 'Feed 4:5'], ['story', 'Story 9:16']];
const CAMERAS: [VideoCamera, string][] = [['tv', 'TV camera'], ['top', 'From above']];

export default function BoardVideoDialog({ art, onClose }: { art: Omit<BoardVideoArt, 'font' | 'heading' | 'shape' | 'camera'>; onClose: () => void }) {
  const [shape, setShape] = useState<VideoShape>('wide');
  const [camera, setCamera] = useState<VideoCamera>('tv');
  const [done, setDone] = useState(0);
  const [video, setVideo] = useState<{ file: File; url: string } | null>(null);
  const [problem, setProblem] = useState<'browser' | 'failed' | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    const stop = new AbortController();
    let url = '';
    setVideo(null);
    setDone(0);
    void (async () => {
      try {
        if (!(await canSaveBoardVideo(shape))) { if (!stop.signal.aborted) setProblem('browser'); return; }
        await document.fonts?.ready;
        const css = getComputedStyle(document.body);
        const font = css.fontFamily || 'system-ui, sans-serif';
        const heading = css.getPropertyValue('--font-heading').trim() || font;
        const blob = await makeBoardVideo({ ...art, font, heading, shape, camera }, p => { if (!stop.signal.aborted) setDone(p); }, stop.signal);
        if (stop.signal.aborted) return;
        url = URL.createObjectURL(blob);
        const name = `${art.board.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'move'}.mp4`;
        setVideo({ file: new File([blob], name, { type: 'video/mp4' }), url });
      } catch (err) {
        if (stop.signal.aborted) return;
        console.error('board video', err);
        setProblem('failed');
      }
    })();
    return () => { stop.abort(); if (url) URL.revokeObjectURL(url); };
  }, [art, tries, shape, camera]);
  const [w, h] = VIDEO_SIZES[shape];

  return (
    <div className="yv-back">
      <PopupPanel onClose={onClose} label="Save as video" className="yv-panel">
        <div className="yv-screen" style={{ aspectRatio: `${w} / ${h}` }}>
          {video && <video src={video.url} playsInline muted loop autoPlay controls aria-label={`${art.board.name} as a video`} />}
        </div>
        <div className="yv-side">
          <h2>{art.board.name} as a video</h2>
          <div className="tb-chips" role="group" aria-label="Shape of the video">
            {SHAPES.map(([k, label]) => <button key={k} type="button" data-view-ok className="tb-chip" aria-pressed={shape === k} onClick={() => setShape(k)}>{label}</button>)}
          </div>
          <div className="tb-chips bv-cam" role="group" aria-label="Camera">
            {CAMERAS.map(([k, label]) => <button key={k} type="button" data-view-ok className="tb-chip" aria-pressed={camera === k} onClick={() => setCamera(k)}>{label}</button>)}
          </div>
          {problem === 'browser' ? (
            <p role="alert">This browser can&apos;t make videos. Open the board in Chrome or Safari on a recent phone or computer and try again.</p>
          ) : problem === 'failed' ? (
            <p role="alert">The video didn&apos;t finish. Close other apps or tabs and try again.</p>
          ) : video ? (
            <p role="status">Made on this device and not uploaded anywhere. Share it to the team chat or save it.</p>
          ) : (
            <>
              <p>Making the video on this device. Keep this page open, it only takes a few seconds.</p>
              <div className="yv-bar" role="progressbar" aria-label="Making the video" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(done * 100)}><i style={{ transform: `scaleX(${done})` }} /></div>
            </>
          )}
          <div className="yv-acts">
            {video && <button type="button" data-view-ok className="btn btn-primary" onClick={() => void shareFile(video.file, art.board.name)}>Share video</button>}
            {video && <button type="button" data-view-ok className="btn btn-secondary" onClick={() => saveFile(video.file)}>Save to this device</button>}
            {problem === 'failed' && <button type="button" data-view-ok className="btn btn-primary" onClick={() => { setProblem(null); setDone(0); setTries(n => n + 1); }}>Try again</button>}
            <button type="button" data-view-ok className="btn btn-secondary" onClick={onClose}>{video || problem ? 'Close' : 'Cancel'}</button>
          </div>
        </div>
      </PopupPanel>
    </div>
  );
}
