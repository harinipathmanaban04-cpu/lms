import { useState, useEffect } from 'react';
import { Navigate, useLocation, useNavigate, Link } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  AlertCircle,
  LogIn,
  ShieldCheck,
  Sparkles,
  KeyRound,
  X,
  ArrowLeft,
} from 'lucide-react';
import logo from '../../assets/logo.png';
import { useAuth } from '../../context/AuthContext.jsx';
import { Spinner } from '../../components/ui.jsx';

export default function Login() {
  const { user, login, notice, clearNotice } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState({});
  const [showForgotModal, setShowForgotModal] = useState(false);

  // Load saved email on mount if Remember Me was previously used
  useEffect(() => {
    const saved = localStorage.getItem('lms.remember_email');
    if (saved) {
      setEmail(saved);
      setRememberMe(true);
    }
  }, []);

  if (user) return <Navigate to={user.role === 'SPECIAL_UPLOAD_TRAINER' ? '/special-upload/dashboard' : `/${user.role}`} replace />;

  const submit = async (e) => {
    e.preventDefault();
    clearNotice();
    const er = {};
    if (!/^\S+@\S+\.\S+$/.test(email)) er.email = 'Enter a valid email address';
    if (!password) er.password = 'Enter your password';
    setErrors(er);
    if (Object.keys(er).length) return;

    setBusy(true);
    setError('');
    try {
      if (rememberMe) {
        localStorage.setItem('lms.remember_email', email.trim());
      } else {
        localStorage.removeItem('lms.remember_email');
      }

      const u = await login(email.trim(), password);
      const dest = u.role === 'SPECIAL_UPLOAD_TRAINER' ? '/special-upload/dashboard' : (loc.state?.from?.startsWith(`/${u.role}`) ? loc.state.from : `/${u.role}`);
      nav(dest, { replace: true });
    } catch (err) {
      setError(err.message || 'Invalid email or password');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F1FAF9] text-[#142B38] relative overflow-y-auto flex flex-col justify-between font-sans selection:bg-[#078F91]/20 selection:text-[#142B38]">
      {/* Background ambient lighting */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden select-none">
        <div className="absolute -top-[20%] -left-[10%] w-[500px] h-[500px] rounded-full bg-[#078F91]/10 blur-[120px]" />
        <div className="absolute top-[40%] -right-[10%] w-[500px] h-[500px] rounded-full bg-[#FF704B]/10 blur-[120px]" />
        <div className="absolute -bottom-[10%] left-[30%] w-[450px] h-[450px] rounded-full bg-[#16B5AA]/10 blur-[120px]" />
      </div>

      {/* Top Bar with Back to Landing Page Link */}
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 relative z-10">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/90 border border-[#DFECEB] text-xs font-semibold text-[#142B38] hover:text-[#078F91] hover:border-[#078F91] shadow-xs transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Home</span>
        </Link>
      </div>

      {/* ------------------------------------------------ MAIN CONTENT (CENTERED LOGIN CARD) */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex items-center justify-center relative z-10">
        <div className="w-full max-w-[400px] sm:max-w-[440px] pt-10 sm:pt-12 animate-fadeUp">
          {/* Light Elevated Login Card */}
          <div className="bg-white rounded-3xl pt-12 pb-7 px-6 sm:pt-14 sm:pb-9 sm:px-9 shadow-[0_16px_50px_rgba(16,61,75,0.08)] border border-[#DFECEB] relative text-[#142B38]">
            {/* Circular Badge at Top (overlapping top border) */}
            <Link
              to="/"
              title="Go to Home"
              className="absolute -top-10 sm:-top-11 left-1/2 -translate-x-1/2 select-none group"
            >
              <div className="w-20 h-20 sm:w-[88px] sm:h-[88px] rounded-full bg-[#E6F5F4] p-3 shadow-md ring-4 ring-[#E6F5F4] border border-[#DFECEB] flex items-center justify-center group-hover:scale-105 transition-transform">
                <img
                  src={logo}
                  alt="Eco Friendly Tech Solutions"
                  className="max-h-12 max-w-12 sm:max-h-14 sm:max-w-14 w-auto h-auto object-contain drop-shadow-sm select-none pointer-events-none"
                />
              </div>
            </Link>

            {/* Card Headings */}
            <div className="text-center mt-2 sm:mt-3">
              <h2 className="text-2xl sm:text-[26px] font-extrabold text-[#142B38] tracking-tight font-display">
                Welcome to <span className="bg-gradient-to-r from-[#078F91] to-[#FF704B] bg-clip-text text-transparent">LearningHub!</span>
              </h2>
              <p className="text-[#667984] text-xs sm:text-[13px] mt-1.5 font-medium">
                Sign in to continue your learning journey
              </p>
            </div>

            {/* Login Form */}
            <form onSubmit={submit} noValidate className="mt-6 space-y-4">
              {/* Error & Alert Notices */}
              {(error || notice) && (
                <div
                  role="alert"
                  className="flex gap-2 items-start rounded-xl bg-rose-50 border border-rose-200 text-rose-700 px-3.5 py-2.5 text-xs font-medium"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-500" />
                  <span>{error || notice}</span>
                </div>
              )}

              {/* Email Field */}
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-bold text-[#142B38] mb-1.5 flex items-center gap-1.5"
                >
                  <Mail className="h-3.5 w-3.5 text-[#078F91]" />
                  <span>Email Address</span>
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-[#667984] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="username"
                    placeholder="you@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-[#DFECEB] bg-white px-3.5 py-2.5 text-sm min-h-[42px] text-[#142B38] placeholder:text-[#667984] pl-10 transition-all duration-150 focus:border-[#078F91] focus:ring-2 focus:ring-[#078F91]/20 focus:outline-none"
                  />
                </div>
                {errors.email && (
                  <p className="text-[11px] text-rose-500 mt-1 font-medium">{errors.email}</p>
                )}
              </div>

              {/* Password Field */}
              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-bold text-[#142B38] mb-1.5 flex items-center gap-1.5"
                >
                  <Lock className="h-3.5 w-3.5 text-[#078F91]" />
                  <span>Password</span>
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-[#667984] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    type={show ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-[#DFECEB] bg-white px-3.5 py-2.5 text-sm min-h-[42px] text-[#142B38] placeholder:text-[#667984] pl-10 pr-11 transition-all duration-150 focus:border-[#078F91] focus:ring-2 focus:ring-[#078F91]/20 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShow((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#667984] hover:text-[#142B38] p-1 rounded-md transition-colors cursor-pointer"
                    aria-label={show ? 'Hide password' : 'Show password'}
                  >
                    {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {errors.password && (
                  <p className="text-[11px] text-rose-500 mt-1 font-medium">{errors.password}</p>
                )}
              </div>

              {/* Remember Me & Forgot Password Row */}
              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-medium text-[#667984]">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-[#DFECEB] bg-white text-[#078F91] focus:ring-[#078F91]/20 cursor-pointer"
                  />
                  <span>Remember me</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowForgotModal(true)}
                  className="text-xs font-semibold text-[#078F91] hover:text-[#FF704B] hover:underline transition-colors cursor-pointer"
                >
                  Forgot Password?
                </button>
              </div>

              {/* Primary Sign In Button */}
              <button
                type="submit"
                disabled={busy}
                className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-[#078F91] to-[#FF704B] text-white font-bold text-sm sm:text-[15px] shadow-md hover:opacity-95 active:scale-[0.99] transition-all duration-200 flex items-center justify-center gap-2.5 disabled:opacity-60 disabled:cursor-not-allowed mt-2 cursor-pointer"
              >
                {busy ? (
                  <Spinner className="h-4 w-4 !text-white" />
                ) : (
                  <LogIn className="h-4 w-4" />
                )}
                <span>Sign In</span>
              </button>

              {/* Security Message */}
              <div className="flex items-center justify-center gap-2 text-xs font-medium text-[#667984] pt-3">
                <ShieldCheck className="h-4 w-4 text-[#16B5AA]" />
                <span>Your data is safe with us</span>
              </div>
            </form>
          </div>
        </div>
      </main>

      {/* ------------------------------------------------ FOOTER (CLEAN & MINIMAL) */}
      <footer className="w-full py-3.5 sm:py-4 border-t border-[#DFECEB] bg-[#E6F5F4]/80 backdrop-blur-sm mt-auto relative z-10">
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-3 text-xs text-[#667984] text-center sm:text-left">
          {/* Left: Security & Powered By */}
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1 font-medium">
            <div className="flex items-center gap-1.5 text-[#078F91]">
              <ShieldCheck className="h-4 w-4 text-[#16B5AA] shrink-0" />
              <span className="font-semibold text-[#142B38]">Secure & Trusted Platform</span>
            </div>
            <span className="text-[#DFECEB] hidden xs:inline">|</span>
            <div className="flex items-center gap-1.5 text-[#667984]">
              <Sparkles className="h-3.5 w-3.5 text-[#078F91] shrink-0" />
              <span>Powered by Eco Friendly Tech Solutions</span>
            </div>
          </div>

          {/* Right: Copyright */}
          <div className="font-medium text-[#667984] text-[11px] sm:text-xs">
            © {new Date().getFullYear()} Eco Friendly Tech Solutions. All rights reserved.
          </div>
        </div>
      </footer>

      {/* ------------------------------------------------ FORGOT PASSWORD MODAL */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-fadeIn" role="dialog">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-[#DFECEB] animate-pop relative text-[#142B38]">
            <button
              onClick={() => setShowForgotModal(false)}
              className="absolute top-4 right-4 p-1.5 text-[#667984] hover:text-[#142B38] rounded-full hover:bg-[#F1FAF9] transition-colors cursor-pointer"
              aria-label="Close dialog"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <span className="h-11 w-11 rounded-2xl bg-[#E9F7F6] text-[#078F91] grid place-items-center shrink-0 border border-[#078F91]/25">
                <KeyRound className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-lg font-bold text-[#142B38]">Reset Password</h3>
                <p className="text-xs text-[#667984]">Administrator-Managed System</p>
              </div>
            </div>

            <div className="space-y-3 text-sm text-[#667984] leading-relaxed bg-[#F1FAF9] p-4 rounded-2xl border border-[#DFECEB]">
              <p>
                LearningHub LMS accounts are managed centrally by your organization. Public self-registration and automated resets are restricted for security.
              </p>
              <p className="text-xs text-[#667984]">
                To reset your password or regain access, please reach out to your training coordinator or Administrator:
              </p>
              <div className="bg-white p-3 rounded-xl border border-[#DFECEB] flex items-center justify-between text-xs font-semibold text-[#078F91]">
                <span>admin@ecofriendlytech.com</span>
                <span className="text-[11px] text-[#667984] font-normal">Administrator</span>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                className="btn-primary px-5 py-2.5 rounded-xl text-xs font-semibold"
              >
                Understood
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
