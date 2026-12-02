import { useEffect, useRef, useState } from 'react';
import { useParams, useOutletContext } from 'react-router-dom';
import {
  Upload, Film, Play, RefreshCw, AlertCircle, CheckCircle2, Clock, User, Image as ImageIcon, X, Trash2, AlertTriangle,
} from 'lucide-react';
import { API_BASE as BASE, api, session, upload } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import {
  PageHeader, SectionCard, DataTable, Modal, Field, StatusBadge, Badge, EmptyState,
  ErrorState, PageLoader, ProgressBar, Spinner,
} from '../../components/ui.jsx';
import { duration, bytes, fmtDateTime } from '../../utils/format.js';

const readDuration = (file) =>
  new Promise((resolve) => {
    let done = false;
    let timer;
    let url = '';
    const finish = (val) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (url) { try { URL.revokeObjectURL(url); } catch {} }
      resolve(Math.round(val) || 60);
    };
    timer = setTimeout(() => finish(60), 4000);
    try {
      const v = document.createElement('video');
      v.preload = 'metadata';
      url = URL.createObjectURL(file);
      v.onloadedmetadata = () => finish(v.duration || 60);
      v.onerror = () => finish(60);
      v.src = url;
    } catch {
      finish(60);
    }
  });

function putWithProgress(url, blobOrFile, contentType, onProgress, signal) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url, true);
    if (contentType) xhr.setRequestHeader('Content-Type', contentType);
    if (signal) {
      if (signal.aborted) return reject(new Error('Upload cancelled'));
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded, e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const etag = xhr.getResponseHeader('ETag') || xhr.getResponseHeader('etag') || '';
        resolve({ etag: etag.replace(/"/g, '') });
      } else {
        const err = new Error(`Storage upload failed (${xhr.status})`);
        if (xhr.status === 0 || xhr.status === 403) err.isNetworkOrCors = true;
        reject(err);
      }
    };
    xhr.onerror = () => {
      const err = new Error('Network interruption while uploading to Cloudflare R2');
      err.isNetworkOrCors = true;
      reject(err);
    };
    xhr.onabort = () => reject(new Error('Upload cancelled'));
    xhr.send(blobOrFile);
  });
}

function postRelayFormWithProgress(path, formData, onProgress, signal) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${BASE}/api${path}`, true);
    if (session.token) xhr.setRequestHeader('Authorization', `Bearer ${session.token}`);
    if (signal) {
      if (signal.aborted) return reject(new Error('Upload cancelled'));
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded, e.total);
    };
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText || '{}'); } catch {}
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
      } else {
        reject(new Error(data.message || `Relay upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('Network error while uploading video'));
    xhr.onabort = () => reject(new Error('Upload cancelled'));
    xhr.send(formData);
  });
}

async function runR2UploadFlow({ initRes, file, thumbFile, onProgress, signal }) {
  const videoId = initRes.videoId;
  let useRelay = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('lms.r2Relay') === '1';
  const enableRelay = () => {
    useRelay = true;
    try { sessionStorage.setItem('lms.r2Relay', '1'); } catch {}
  };

  if (thumbFile && initRes.thumbnailUpload?.uploadUrl) {
    if (!useRelay) {
      try {
        await putWithProgress(initRes.thumbnailUpload.uploadUrl, thumbFile, thumbFile.type || 'image/jpeg', null, signal);
      } catch (e) {
        if (e.message === 'Upload cancelled') throw e;
        if (e.isNetworkOrCors) enableRelay();
        else throw e;
      }
    }
    if (useRelay) {
      const tfd = new FormData();
      tfd.append('chunk', thumbFile);
      await postRelayFormWithProgress(`/special-upload/videos/${videoId}/relay-thumbnail`, tfd, null, signal);
    }
  }

  if (initRes.mode === 'local') {
    const fd = new FormData();
    fd.append('video', file);
    await upload(`/special-upload/videos/${videoId}/local-upload`, fd, (p) => onProgress(p));
    return { videoId };
  }

  if (initRes.mode === 'single') {
    if (!useRelay) {
      try {
        await putWithProgress(
          initRes.uploadUrl,
          file,
          file.type || 'video/mp4',
          (loaded, total) => onProgress(Math.min(99, Math.round((loaded / total) * 100))),
          signal
        );
      } catch (e) {
        if (e.message === 'Upload cancelled') throw e;
        if (!e.isNetworkOrCors) throw e;
        enableRelay();
      }
    }
    if (useRelay) {
      const fd = new FormData();
      fd.append('video', file);
      await postRelayFormWithProgress(
        `/special-upload/videos/${videoId}/relay-single`,
        fd,
        (loaded, total) => onProgress(Math.min(99, Math.round((loaded / total) * 100))),
        signal
      );
    }
    await api.post(`/special-upload/videos/${videoId}/complete`, {
      mode: 'single',
      thumbnailUploaded: Boolean(thumbFile && initRes.thumbnailUpload),
    });
    onProgress(100);
    return { videoId };
  }

  // Multipart upload for large 1-2 hour videos with per-part retry & automatic server-relay fallback on R2 CORS block
  const partSize = initRes.partSize || 10 * 1024 * 1024;
  const totalParts = Math.ceil(file.size / partSize);
  const parts = [];
  let uploadedBytes = 0;

  for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
    if (signal?.aborted) throw new Error('Upload cancelled');
    const start = (partNumber - 1) * partSize;
    const end = Math.min(file.size, start + partSize);
    const chunk = file.slice(start, end);

    let lastErr;
    let partEtag = '';
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        if (!useRelay) {
          const { url } = await api.post(`/special-upload/videos/${videoId}/part-url`, { partNumber });
          try {
            const res = await putWithProgress(
              url,
              chunk,
              'application/octet-stream',
              (loaded) => {
                const totalLoaded = uploadedBytes + loaded;
                onProgress(Math.min(99, Math.round((totalLoaded / file.size) * 100)));
              },
              signal
            );
            partEtag = res.etag;
            lastErr = null;
            break;
          } catch (e) {
            if (e.message === 'Upload cancelled') throw e;
            if (e.isNetworkOrCors) {
              enableRelay();
            } else {
              throw e;
            }
          }
        }

        if (useRelay) {
          const pfd = new FormData();
          pfd.append('chunk', chunk, `part-${partNumber}.bin`);
          const res = await postRelayFormWithProgress(
            `/special-upload/videos/${videoId}/relay-part/${partNumber}`,
            pfd,
            (loaded) => {
              const totalLoaded = uploadedBytes + loaded;
              onProgress(Math.min(99, Math.round((totalLoaded / file.size) * 100)));
            },
            signal
          );
          partEtag = res.etag;
          lastErr = null;
          break;
        }
      } catch (e) {
        lastErr = e;
        if (signal?.aborted || e.message === 'Upload cancelled') throw e;
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }
    if (lastErr) throw lastErr;
    uploadedBytes += chunk.size;
    parts.push({ partNumber, etag: partEtag || `part-${partNumber}` });
    onProgress(Math.min(99, Math.round((uploadedBytes / file.size) * 100)));
  }

  await api.post(`/special-upload/videos/${videoId}/complete`, {
    mode: 'multipart',
    parts,
    thumbnailUploaded: Boolean(thumbFile && initRes.thumbnailUpload),
  });
  onProgress(100);
  return { videoId };
}

function UploadCourseVideoModal({ course, nextSequence, retryVideo, onClose, onDone }) {
  const toast = useToast();
  const [title, setTitle] = useState(retryVideo?.title || '');
  const [chapterTitle, setChapterTitle] = useState(retryVideo?.chapterTitle || '');
  const [description, setDescription] = useState(retryVideo?.description || '');
  const [sequence, setSequence] = useState(retryVideo?.sequence || nextSequence || 1);
  const [durationSec, setDurationSec] = useState(retryVideo?.durationSec || 60);
  const [file, setFile] = useState(null);
  const [thumbFile, setThumbFile] = useState(null);
  const [pct, setPct] = useState(0);
  const [phase, setPhase] = useState('');
  const [running, setRunning] = useState(false);
  const abortRef = useRef(null);
  const fileRef = useRef(null);
  const thumbRef = useRef(null);

  const handleVideoSelect = async (f) => {
    if (!f) return;
    if (!/^video\//i.test(f.type) && !/\.(mp4|webm|mov|mkv|m4v)$/i.test(f.name)) {
      return toast.error('Only MP4, WebM, MOV, and MKV video files are supported.');
    }
    setFile(f);
    if (!title.trim()) {
      setTitle(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim());
    }
    const dur = await readDuration(f);
    if (dur > 0) setDurationSec(dur);
  };

  const handleThumbSelect = (f) => {
    if (!f) return;
    if (!/^image\//i.test(f.type) && !/\.(png|jpe?g|webp)$/i.test(f.name)) {
      return toast.error('Thumbnail must be PNG, JPG, or WebP.');
    }
    setThumbFile(f);
  };

  const cancelUpload = () => {
    abortRef.current?.abort();
  };

  const submit = async (e) => {
    e.preventDefault();
    if (running) return;
    if (!title.trim()) return toast.error('Video title is required');
    if (!chapterTitle.trim()) return toast.error('Course module / topic is required');
    if (!file) return toast.error('Please select a video file');

    setRunning(true);
    setPct(0);
    setPhase('Initializing secure Cloudflare R2 upload…');
    const controller = new AbortController();
    abortRef.current = controller;
    let activeVideoId = retryVideo?._id || null;

    try {
      const initRes = retryVideo
        ? await api.post(`/special-upload/videos/${retryVideo._id}/retry`, {
            fileSize: file.size,
            originalName: file.name,
            contentType: file.type || 'video/mp4',
          })
        : await api.post('/special-upload/videos/init', {
            courseId: course._id,
            title: title.trim(),
            description: description.trim(),
            chapterTitle: chapterTitle.trim(),
            durationSec: Math.max(1, Number(durationSec) || 60),
            sequence: Math.max(1, Number(sequence) || 1),
            originalName: file.name,
            contentType: file.type || 'video/mp4',
            fileSize: file.size,
            hasThumbnail: Boolean(thumbFile),
            thumbnailName: thumbFile?.name || '',
            thumbnailType: thumbFile?.type || 'image/jpeg',
          });

      activeVideoId = initRes.videoId;
      setPhase(initRes.mode === 'multipart' ? 'Uploading large video in chunks to Cloudflare R2…' : 'Uploading video to Cloudflare R2…');

      await runR2UploadFlow({
        initRes,
        file,
        thumbFile,
        onProgress: (p) => {
          setPct(p);
          if (p >= 99) setPhase('Verifying upload in Cloudflare R2 & notifying assigned trainer…');
        },
        signal: controller.signal,
      });

      toast.success('Video uploaded to Cloudflare R2 and delivered to the assigned trainer!');
      onDone?.();
      onClose();
    } catch (err) {
      const msg = err.message || 'Video upload failed';
      if (activeVideoId) {
        await api.post(`/special-upload/videos/${activeVideoId}/fail`, { reason: msg }, { silent: true }).catch(() => {});
      }
      toast.error(msg);
      onDone?.();
    } finally {
      setRunning(false);
      setPhase('');
      abortRef.current = null;
    }
  };

  return (
    <Modal
      open
      onClose={running ? undefined : onClose}
      dismissable={!running}
      size="lg"
      title={retryVideo ? `Retry Upload: ${retryVideo.title}` : `Upload Video to ${course.title}`}
      subtitle="Videos upload directly to Cloudflare R2 and are delivered to the assigned course trainer."
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Video Title *">
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} disabled={running} placeholder="e.g. Python Variables & Data Types" required />
          </Field>
          <Field label="Course Module / Topic *">
            <input className="input" value={chapterTitle} onChange={(e) => setChapterTitle(e.target.value)} disabled={running} placeholder="e.g. Module 1: Fundamentals" required />
          </Field>
        </div>

        <Field label="Video Description">
          <textarea className="input min-h-[76px]" value={description} onChange={(e) => setDescription(e.target.value)} disabled={running} placeholder="Briefly describe what students will learn in this video…" />
        </Field>

        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Sequence / Order Number">
            <input type="number" min={1} className="input" value={sequence} onChange={(e) => setSequence(e.target.value)} disabled={running} />
          </Field>
          <Field label="Detected Duration (seconds)">
            <input type="number" min={1} className="input" value={durationSec} onChange={(e) => setDurationSec(e.target.value)} disabled={running} />
          </Field>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#526B78] mb-1.5">Video File * (MP4, WebM, MOV, MKV)</label>
            <input ref={fileRef} type="file" accept="video/*,.mkv" className="hidden" onChange={(e) => handleVideoSelect(e.target.files?.[0])} />
            <button
              type="button"
              disabled={running}
              onClick={() => fileRef.current?.click()}
              className="w-full p-3.5 rounded-xl border-2 border-dashed border-[#CBE3E2] hover:border-blue-500 text-left flex items-center gap-3 transition-colors"
            >
              <Film className="h-5 w-5 text-blue-600 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-[#142B38] truncate">{file ? file.name : 'Choose video file (supports 1-2 hr videos)'}</p>
                <p className="text-[11px] text-[#667984]">{file ? `${bytes(file.size)} · ${duration(durationSec)}` : 'Up to 5 GB via direct R2 multipart upload'}</p>
              </div>
            </button>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#526B78] mb-1.5">Optional Thumbnail</label>
            <input ref={thumbRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => handleThumbSelect(e.target.files?.[0])} />
            <button
              type="button"
              disabled={running}
              onClick={() => thumbRef.current?.click()}
              className="w-full p-3.5 rounded-xl border-2 border-dashed border-[#CBE3E2] hover:border-[#078F91] text-left flex items-center gap-3 transition-colors"
            >
              <ImageIcon className="h-5 w-5 text-[#078F91] shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-[#142B38] truncate">{thumbFile ? thumbFile.name : 'Optional cover image'}</p>
                <p className="text-[11px] text-[#667984]">{thumbFile ? bytes(thumbFile.size) : 'PNG, JPG, or WebP'}</p>
              </div>
              {thumbFile && !running && (
                <span onClick={(e) => { e.stopPropagation(); setThumbFile(null); }} className="p-1 rounded-lg hover:bg-rose-50 text-rose-500">
                  <X className="h-3.5 w-3.5" />
                </span>
              )}
            </button>
          </div>
        </div>

        {running && (
          <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-blue-900">
              <span className="flex items-center gap-2"><Spinner className="h-4 w-4 text-blue-600" /> {phase}</span>
              <span>{pct}%</span>
            </div>
            <ProgressBar value={pct} height="h-2" />
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          {running ? (
            <button type="button" className="btn-ghost text-rose-600" onClick={cancelUpload}>Cancel Upload</button>
          ) : (
            <button type="button" className="btn-ghost" onClick={onClose}>Close</button>
          )}
          <button type="submit" disabled={running || !file} className="btn-primary">
            <Upload className="h-4 w-4" />
            <span>{running ? `Uploading ${pct}%…` : retryVideo ? 'Retry Upload' : 'Upload to Cloudflare R2'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}

function SpecialVideoPreviewModal({ video, onClose }) {
  const [src, setSrc] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!video?._id) { setSrc(''); setErr(''); return; }
    setLoading(true);
    setErr('');
    api.get(`/special-upload/videos/${video._id}/preview`)
      .then((r) => {
        if (r.mediaToken) session.setMedia(r.mediaToken);
        const token = r.mediaToken || session.media || '';
        setSrc(`${BASE}${r.streamUrl}?t=${encodeURIComponent(token)}`);
      })
      .catch((e) => setErr(e.message || 'Unable to load preview'))
      .finally(() => setLoading(false));
  }, [video?._id]);

  return (
    <Modal open={Boolean(video)} onClose={onClose} size="lg" title={video?.title} subtitle={video?.chapterTitle}>
      {loading ? (
        <div className="py-16 grid place-items-center"><Spinner className="h-7 w-7" /></div>
      ) : err ? (
        <div className="p-6 text-center text-sm text-rose-600">{err}</div>
      ) : src ? (
        <video src={src} controls autoPlay className="w-full rounded-xl bg-black max-h-[65vh]" />
      ) : null}
    </Modal>
  );
}

export default function SpecialCourseVideos() {
  const { courseId } = useParams();
  const { reloadCourses } = useOutletContext() || {};
  const toast = useToast();
  const { data, setData, loading, error, reload } = useApi(
    () => api.get(`/special-upload/courses/${courseId}`),
    [courseId],
    { events: ['special-video:updated', 'video:published', 'video:deleted'] }
  );

  const [uploadOpen, setUploadOpen] = useState(false);
  const [retryTarget, setRetryTarget] = useState(null);
  const [previewVideo, setPreviewVideo] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  if (loading && !data) return <PageLoader label="Loading course videos…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  const course = data?.course || {};
  const trainers = data?.assignedTrainers || [];
  const videos = data?.videos || [];

  const handleDone = () => {
    reload();
    reloadCourses?.();
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    const target = deleteTarget;
    setDeleting(true);
    try {
      await api.del(`/special-upload/videos/${target._id}`);
      setData((prev) => (prev ? { ...prev, videos: (prev.videos || []).filter((x) => x._id !== target._id) } : prev));
      toast.success(`"${target.title}" was permanently deleted across all portals and Cloudflare R2.`);
      setDeleteTarget(null);
      handleDone();
    } catch (e) {
      toast.error(e.message || 'Could not delete video');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Course Title, Description & Single Upload Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <h1 className="text-2xl sm:text-[28px] font-extrabold font-display tracking-tight text-[#142B38] dark:text-white leading-tight">
            {course.title}
          </h1>
          {course.description && (
            <p className="max-w-3xl text-sm sm:text-[15px] leading-relaxed text-[#526B78] dark:text-slate-300">
              {course.description}
            </p>
          )}
        </div>
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => { setRetryTarget(null); setUploadOpen(true); }}
            className="btn-primary h-11 px-5 rounded-xl text-sm font-bold inline-flex items-center gap-2 shadow-sm"
          >
            <Upload className="h-4 w-4" />
            <span>Upload Video</span>
          </button>
        </div>
      </div>

      {/* Assigned Course Trainer Card */}
      <div className="card card-accent-none rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="h-11 w-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900 text-blue-600 dark:text-blue-400 grid place-items-center shrink-0">
            <User className="h-5 w-5" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#667984] dark:text-slate-400">
              Assigned Course Trainer
            </p>
            {trainers.length > 0 ? (
              <div className="space-y-0.5">
                {trainers.map((t) => (
                  <div key={t._id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="text-[15px] font-bold text-[#142B38] dark:text-white">{t.name}</span>
                    <span className="text-xs text-[#667984] dark:text-slate-400 break-all">{t.email}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>No trainer assigned yet — uploads will be queued in Awaiting Trainer Assignment</span>
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap sm:justify-end shrink-0 pt-1 sm:pt-0 border-t sm:border-t-0 border-[#DFECEB] dark:border-slate-800">
          {course.code && <Badge tone="blue">{course.code}</Badge>}
          <span className="text-xs font-semibold text-[#526B78] dark:text-slate-300 bg-[#F1FAF9] dark:bg-slate-800 border border-[#DFECEB] dark:border-slate-700 px-3 py-1 rounded-full">
            {videos.length} uploaded video{videos.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      {/* Uploaded Videos & Transfer History */}
      <SectionCard
        accent="none"
        title="Uploaded Videos & Transfer History"
        subtitle="Every video uploaded to this course and its current trainer/student delivery status"
        bodyClass="p-0"
      >
        {videos.length === 0 && !loading ? (
          <div className="px-6 py-10 sm:py-12">
            <EmptyState
              compact
              title="No videos uploaded for this course yet"
              text="Use the Upload Video button above to upload a course video directly to Cloudflare R2 and deliver it to the assigned trainer."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <DataTable
              loading={loading && !data}
              rows={videos}
              columns={[
                {
                  key: 'seq',
                  label: '#',
                  render: (v) => <span className="font-bold text-[#526B78] dark:text-slate-300 whitespace-nowrap">#{v.sequence}</span>,
                },
                {
                  key: 'title',
                  label: 'Video',
                  render: (v) => (
                    <div className="min-w-[200px] max-w-[280px]">
                      <p className="font-bold text-[#142B38] dark:text-white truncate">{v.title}</p>
                      <p className="text-xs text-[#667984] dark:text-slate-400 truncate">{v.chapterTitle}</p>
                      {v.description && <p className="text-xs text-[#8CA0AB] truncate mt-0.5">{v.description}</p>}
                    </div>
                  ),
                },
                {
                  key: 'meta',
                  label: 'Details',
                  render: (v) => (
                    <div className="text-xs text-[#526B78] dark:text-slate-300 space-y-0.5 whitespace-nowrap">
                      <p className="flex items-center gap-1"><Clock className="h-3.5 w-3.5 shrink-0" /> {duration(v.durationSec)}</p>
                      {v.file?.size ? <p>{bytes(v.file.size)}</p> : null}
                    </div>
                  ),
                },
                {
                  key: 'trainer',
                  label: 'Assigned Trainer',
                  render: (v) => (
                    <span className="text-sm font-medium text-[#142B38] dark:text-slate-200 whitespace-nowrap">
                      {v.trainer?.name || <span className="text-xs text-amber-600 font-semibold">Pending Assignment</span>}
                    </span>
                  ),
                },
                {
                  key: 'status',
                  label: 'Status',
                  render: (v) => (
                    <div className="space-y-1 min-w-[150px]">
                      <StatusBadge status={v.specialStatus} />
                      {v.verifiedInR2 && (
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1 font-medium">
                          <CheckCircle2 className="h-3 w-3 shrink-0" /> R2 Verified
                        </p>
                      )}
                      {v.uploadError && <p className="text-[11px] text-rose-600 max-w-[220px]">{v.uploadError}</p>}
                      {v.rejectionReason && <p className="text-[11px] text-rose-600 max-w-[220px]">Rejected: {v.rejectionReason}</p>}
                    </div>
                  ),
                },
                {
                  key: 'dt',
                  label: 'Uploaded At',
                  render: (v) => <span className="text-xs text-[#667984] dark:text-slate-400 whitespace-nowrap">{fmtDateTime(v.createdAt)}</span>,
                },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (v) => (
                    <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                      {['UPLOAD_FAILED', 'PROCESSING_FAILED'].includes(v.specialStatus) ? (
                        <button
                          type="button"
                          className="btn-soft btn-sm text-amber-700"
                          onClick={() => { setRetryTarget(v); setUploadOpen(true); }}
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Retry
                        </button>
                      ) : v.specialStatus !== 'UPLOADING' && (
                        <button type="button" className="btn-primary btn-sm" onClick={() => setPreviewVideo(v)}>
                          <Play className="h-3.5 w-3.5" /> Preview
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-ghost btn-sm text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50"
                        title="Delete video permanently"
                        onClick={() => setDeleteTarget(v)}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </button>
                    </div>
                  ),
                },
              ]}
            />
          </div>
        )}
      </SectionCard>

      {uploadOpen && (
        <UploadCourseVideoModal
          course={course}
          nextSequence={data?.nextSequence || 1}
          retryVideo={retryTarget}
          onClose={() => { setUploadOpen(false); setRetryTarget(null); }}
          onDone={handleDone}
        />
      )}

      <SpecialVideoPreviewModal video={previewVideo} onClose={() => setPreviewVideo(null)} />

      <Modal
        open={Boolean(deleteTarget)}
        onClose={deleting ? undefined : () => setDeleteTarget(null)}
        dismissable={!deleting}
        size="md"
        title={deleteTarget?.status === 'published' || deleteTarget?.specialStatus === 'PUBLISHED_TO_STUDENTS' ? 'Delete Published Video?' : 'Delete Video?'}
        subtitle={deleteTarget ? `${deleteTarget.title} · ${course.title}` : ''}
        footer={
          <>
            <button type="button" className="btn-ghost" disabled={deleting} onClick={() => setDeleteTarget(null)}>
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={confirmDelete}
              className="btn-primary bg-rose-600 hover:bg-rose-700 border-rose-600 text-white"
            >
              {deleting ? <Spinner className="h-4 w-4 text-white" /> : <Trash2 className="h-4 w-4" />}
              <span>{deleting ? 'Deleting…' : 'Delete Permanently'}</span>
            </button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-[#142B38] dark:text-slate-200">
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-300 text-xs">
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            <span>Are you sure you want to permanently delete this video? This action cannot be undone.</span>
          </div>
          <p className="text-xs font-semibold text-[#526B78] dark:text-slate-400">This action will:</p>
          <ul className="list-disc pl-5 space-y-1 text-xs text-[#526B78] dark:text-slate-300">
            <li>Remove the video from the assigned trainer&apos;s portal.</li>
            <li>Remove the video from all assigned students&apos; portals.</li>
            <li>Remove it from the course video list.</li>
            <li>Prevent students from accessing its video URL.</li>
            <li>Remove its associated Cloudflare R2 video object.</li>
          </ul>
        </div>
      </Modal>
    </div>
  );
}
