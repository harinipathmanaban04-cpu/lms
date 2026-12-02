import { useEffect, useMemo, useState } from 'react';
import { LayoutGrid, BookOpen, Lock, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import PortalLayout from '../../layouts/PortalLayout.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Modal, Spinner } from '../../components/ui.jsx';
import { api } from '../../services/api.js';
import { useSocketEvent } from '../../hooks/useApi.js';

function ForcePasswordChangeModal({ onDone }) {
  const { setUser } = useAuth();
  const toast = useToast();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    if (!currentPassword) return setErr('Enter your current password');
    if (newPassword.length < 8 || !/[a-z]/.test(newPassword) || !/[A-Z]/.test(newPassword) || !/\d/.test(newPassword)) {
      return setErr('New password must be at least 8 characters and include uppercase, lowercase, and a number.');
    }
    if (newPassword !== confirmPassword) return setErr('Passwords do not match.');

    setBusy(true);
    try {
      const r = await api.post('/special-upload/change-password', { currentPassword, newPassword, confirmPassword });
      setUser(r.user);
      toast.success('Password updated successfully! Welcome to the Special Upload Portal.');
      onDone?.();
    } catch (error) {
      setErr(error.message || 'Failed to update password');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      dismissable={false}
      size="md"
      title="Change Initial Password"
      subtitle="For security, you must set a new personal password on your first login before uploading course videos."
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs">
          <ShieldCheck className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
          <span>Use at least 8 characters with uppercase, lowercase, and a numeric digit.</span>
        </div>
        {err && <p className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{err}</p>}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-[#526B78] mb-1">Current Password</label>
          <div className="relative">
            <Lock className="h-4 w-4 text-[#667984] absolute left-3 top-1/2 -translate-y-1/2" />
            <input type={show ? 'text' : 'password'} value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="input pl-9 pr-9" placeholder="Enter initial password" />
            <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#667984]">
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-[#526B78] mb-1">New Password</label>
          <input type={show ? 'text' : 'password'} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="input" placeholder="Minimum 8 chars, upper + lower + number" />
        </div>
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-[#526B78] mb-1">Confirm New Password</label>
          <input type={show ? 'text' : 'password'} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="input" placeholder="Re-enter new password" />
        </div>
        <button type="submit" disabled={busy} className="btn-primary w-full justify-center">
          {busy ? <Spinner className="h-4 w-4 text-white" /> : null}
          <span>{busy ? 'Updating Password…' : 'Save New Password & Continue'}</span>
        </button>
      </form>
    </Modal>
  );
}

export default function SpecialUploadLayout() {
  const { user } = useAuth();
  const [courses, setCourses] = useState([]);

  const loadCourses = () => {
    if (user?.mustChangePassword) return;
    api.get('/special-upload/courses', null, { silent: true })
      .then((r) => setCourses(r.items || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadCourses();
  }, [user?.mustChangePassword]); // eslint-disable-line react-hooks/exhaustive-deps

  useSocketEvent('special-video:updated', loadCourses);

  const customCfg = useMemo(() => ({
    label: 'Special Uploader',
    base: '/special-upload',
    sections: [
      {
        title: 'Overview',
        items: [
          { to: '/special-upload/dashboard', label: 'Dashboard', icon: LayoutGrid, end: true },
        ],
      },
      {
        title: 'Courses',
        items: courses.map((c) => ({
          to: `/special-upload/courses/${c._id}`,
          label: c.title,
          icon: BookOpen,
        })),
      },
    ],
  }), [courses]);

  return (
    <>
      {user?.mustChangePassword && <ForcePasswordChangeModal onDone={loadCourses} />}
      <PortalLayout
        role="SPECIAL_UPLOAD_TRAINER"
        customCfg={customCfg}
        outletContext={{ courses, reloadCourses: loadCourses }}
      />
    </>
  );
}
