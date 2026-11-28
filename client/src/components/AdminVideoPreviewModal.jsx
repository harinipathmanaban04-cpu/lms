import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle, BookOpen, Clock, Film, Maximize, Minimize,
  Pause, Play, RefreshCw, ShieldCheck, User, Volume2, VolumeX,
} from 'lucide-react';
import { api, session } from '../services/api.js';
import { Badge, Modal, Spinner, StatusBadge, cx } from './ui.jsx';
import { bytes, duration, fmtDate } from '../utils/format.js';

const BASE = import.meta.env.VITE_API_URL || '';

function describeMediaError(code) {
  switch (code) {
    case 1: return 'Video playback was aborted before loading completed.';
    case 2: return 'Network interruption occurred while streaming the video. Check your connection and retry.';
    case 3: return 'Video decoding failed. The video file may be corrupted or use an unsupported codec.';
    case 4: return 'Video could not be loaded. The format may be unsupported, the file may be missing, or the access link expired.';
    default: return 'Unable to play this video. Try refreshing the preview link.';
  }
}

export default function AdminVideoPreviewModal({ video, onClose }) {
  const wrapRef = useRef(null);
  const videoRef = useRef(null);

  const [loadingUrl, setLoadingUrl] = useState(false);
  const [streamSrc, setStreamSrc] = useState('');
  const [metaVideo, setMetaVideo] = useState(null);
  const [err, setErr] = useState('');

  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(0);
  const [vol, setVol] = useState(1);
  const [muted, setMuted] = useState(false);
  const [full, setFull] = useState(false);

  const loadPreview = useCallback(async (target) => {
    if (!target?._id) return;
    setLoadingUrl(true);
    setErr('');
    setReady(false);
    setPlaying(false);
    setCur(0);
    setDur(target.durationSec || 0);
    try {
      const res = await api.get(`/admin/videos/${target._id}/preview`);
      if (res.mediaToken) session.setMedia(res.mediaToken);
      const token = res.mediaToken || session.media || '';
      const sep = res.streamUrl.includes('?') ? '&' : '?';
      setMetaVideo(res.video || target);
      setStreamSrc(`${BASE}${res.streamUrl}${sep}t=${encodeURIComponent(token)}`);
    } catch (e) {
      setStreamSrc('');
      if (e.status === 401 || e.status === 403) {
        setErr('Unauthorized: Only active Admin accounts can preview course videos.');
      } else {
        setErr(e.message || 'Could not load video preview.');
      }
    } finally {
      setLoadingUrl(false);
    }
  }, []);

  useEffect(() => {
    if (!video) {
      setStreamSrc('');
      setMetaVideo(null);
      setErr('');
      setPlaying(false);
      setReady(false);
      return;
    }
    loadPreview(video);
  }, [video, loadPreview]);

  useEffect(() => {
    const onFull = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFull);
    return () => document.removeEventListener('fullscreenchange', onFull);
  }, []);

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el || err) return;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  };

  const seekTo = (t) => {
    const el = videoRef.current;
    if (!el || !Number.isFinite(t)) return;
    const max = el.duration || dur || 0;
    el.currentTime = Math.max(0, Math.min(t, max));
  };

  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else wrapRef.current?.requestFullscreen?.().catch(() => {});
  };

  const onKeyDown = (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    if (e.code === 'ArrowLeft') { e.preventDefault(); seekTo((videoRef.current?.currentTime || 0) - 5); }
    if (e.code === 'ArrowRight') { e.preventDefault(); seekTo((videoRef.current?.currentTime || 0) + 5); }
    if (e.key === 'f' || e.key === 'F') { e.preventDefault(); toggleFull(); }
  };

  const info = metaVideo || video;
  const total = dur || info?.durationSec || 0;

  return (
    <Modal
      open={Boolean(video)}
      onClose={onClose}
      size="xl"
      title={info?.title || 'Video preview'}
      subtitle={info ? `${info.chapterTitle || 'Lesson'} · ${info.course?.title || 'Course'}` : ''}
      footer={(
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs text-[#667984]">
            <ShieldCheck className="h-4 w-4 text-[#078F91] shrink-0" />
            Admin preview mode · Does not affect student attendance or progress
          </span>
          <button type="button" className="btn-primary" onClick={onClose}>Close</button>
        </div>
      )}
    >
      {info && (
        <div className="space-y-4">
          <div
            ref={wrapRef}
            tabIndex={0}
            onKeyDown={onKeyDown}
            className={cx(
              'relative bg-[#08151B] group select-none outline-none overflow-hidden',
              full ? 'h-screen w-screen' : 'aspect-video w-full rounded-xl border border-[#103D4B]/30 shadow-md'
            )}
          >
            {streamSrc && !err && (
              <video
                ref={videoRef}
                key={streamSrc}
                src={streamSrc}
                className="w-full h-full bg-black object-contain"
                playsInline
                preload="metadata"
                onClick={togglePlay}
                onLoadedMetadata={(e) => {
                  const el = e.currentTarget;
                  if (Number.isFinite(el.duration) && el.duration > 0) setDur(Math.round(el.duration));
                  setReady(true);
                }}
                onCanPlay={() => setReady(true)}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onTimeUpdate={(e) => setCur(e.currentTarget.currentTime)}
                onEnded={() => setPlaying(false)}
                onError={(e) => {
                  setPlaying(false);
                  setReady(true);
                  setErr(describeMediaError(e.currentTarget.error?.code));
                }}
              />
            )}

            {(loadingUrl || (streamSrc && !ready && !err)) && (
              <div className="absolute inset-0 grid place-items-center bg-[#08151B]/80 text-white">
                <div className="flex flex-col items-center gap-2.5">
                  <Spinner className="h-9 w-9 !text-[#16B5AA]" />
                  <p className="text-xs text-white/75">Loading video preview…</p>
                </div>
              </div>
            )}

            {err && (
              <div className="absolute inset-0 grid place-items-center bg-[#08151B]/95 p-6 text-center text-white">
                <div className="max-w-md space-y-3">
                  <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-rose-500/20 text-rose-300">
                    <AlertTriangle className="h-6 w-6" />
                  </span>
                  <p className="text-sm font-semibold text-white">Video preview unavailable</p>
                  <p className="text-xs leading-relaxed text-white/75">{err}</p>
                  <button
                    type="button"
                    onClick={() => loadPreview(video)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#078F91] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0E7C86]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Refresh &amp; retry
                  </button>
                </div>
              </div>
            )}

            {streamSrc && ready && !playing && !err && (
              <button
                type="button"
                onClick={togglePlay}
                aria-label="Play video"
                className="absolute inset-0 grid place-items-center bg-black/20 transition hover:bg-black/30"
              >
                <span className="grid h-16 w-16 place-items-center rounded-full bg-gradient-to-r from-[#078F91] to-[#16B5AA] text-white shadow-xl transition-transform hover:scale-105">
                  <Play className="ml-1 h-8 w-8" fill="currentColor" />
                </span>
              </button>
            )}

            {streamSrc && !err && (
              <div
                className={cx(
                  'absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-4 pb-3 pt-10 transition-opacity',
                  playing ? 'opacity-0 group-hover:opacity-100 focus-within:opacity-100' : 'opacity-100'
                )}
              >
                <div className="relative flex h-5 items-center">
                  <div className="absolute inset-x-0 h-1.5 overflow-hidden rounded-full bg-white/25">
                    <div
                      className="h-full bg-gradient-to-r from-[#078F91] to-[#FF704B]"
                      style={{ width: `${total ? Math.min(100, (cur / total) * 100) : 0}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={total || 1}
                    step={0.1}
                    value={Math.min(cur, total || 1)}
                    onChange={(e) => seekTo(Number(e.target.value))}
                    className="relative h-5 w-full cursor-pointer opacity-0"
                    aria-label="Seek video"
                  />
                </div>
                <div className="mt-1.5 flex items-center gap-3 text-white">
                  <button type="button" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'} className="hover:text-[#5FD3C6]">
                    {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
                  </button>
                  <span className="text-xs tabular-nums text-white/90">
                    {duration(cur)} / {duration(total)}
                  </span>
                  <div className="ml-auto flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        const el = videoRef.current;
                        if (!el) return;
                        el.muted = !el.muted;
                        setMuted(el.muted);
                      }}
                      aria-label={muted || vol === 0 ? 'Unmute' : 'Mute'}
                      className="hover:text-[#5FD3C6]"
                    >
                      {muted || vol === 0 ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
                    </button>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={muted ? 0 : vol}
                      onChange={(e) => {
                        const el = videoRef.current;
                        if (!el) return;
                        const next = Number(e.target.value);
                        el.volume = next;
                        el.muted = next === 0;
                        setVol(next);
                        setMuted(next === 0);
                      }}
                      className="hidden w-20 accent-[#16B5AA] sm:block"
                      aria-label="Volume"
                    />
                    <button type="button" onClick={toggleFull} aria-label={full ? 'Exit fullscreen' : 'Fullscreen'} className="hover:text-[#5FD3C6]">
                      {full ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="grid gap-3 rounded-xl border border-[#DFECEB] bg-[#F5F9F8] p-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex items-start gap-2.5 min-w-0">
              <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-[#078F91]" />
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#667984]">Course</p>
                <p className="truncate text-sm font-semibold text-[#142B38]">{info.course?.title || '—'}</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5 min-w-0">
              <User className="mt-0.5 h-4 w-4 shrink-0 text-[#078F91]" />
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#667984]">Trainer</p>
                <p className="truncate text-sm font-semibold text-[#142B38]">{info.trainer?.name || '—'}</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5 min-w-0">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#078F91]" />
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#667984]">Duration</p>
                <p className="truncate text-sm font-semibold text-[#142B38]">
                  {duration(total)}{info.file?.size ? ` · ${bytes(info.file.size)}` : ''}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5 min-w-0">
              <Film className="mt-0.5 h-4 w-4 shrink-0 text-[#078F91]" />
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#667984]">Status</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <StatusBadge status={info.status} />
                  {info.createdAt && <Badge tone="slate">{fmtDate(info.createdAt)}</Badge>}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
