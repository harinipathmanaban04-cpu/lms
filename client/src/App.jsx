import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { ConfirmProvider, PageLoader } from './components/ui.jsx';
import PortalLayout from './layouts/PortalLayout.jsx';
import Login from './pages/auth/Login.jsx';

const L = (f) => lazy(f);
const LandingPage = L(() => import('./pages/landing/LandingPage.jsx'));
const CoursesPage = L(() => import('./pages/landing/InfoPages.jsx').then((m) => ({ default: m.CoursesPage })));
const AboutPage = L(() => import('./pages/landing/InfoPages.jsx').then((m) => ({ default: m.AboutPage })));
const WhyChoosePage = L(() => import('./pages/landing/InfoPages.jsx').then((m) => ({ default: m.WhyChoosePage })));
const BootcampPage = L(() => import('./pages/landing/InfoPages.jsx').then((m) => ({ default: m.BootcampPage })));
const CoursePage = L(() => import('./pages/landing/CoursePage.jsx'));
const Dashboard = L(() => import('./pages/admin/Dashboard.jsx'));
const Accounts = L(() => import('./pages/admin/Accounts.jsx'));
const Teams = L(() => import('./pages/admin/Teams.jsx'));
const AdminCourses = L(() => import('./pages/admin/Courses.jsx'));
const TrainerList = L(() => import('./pages/admin/Trainers.jsx').then((m) => ({ default: m.TrainerList })));
const TrainerDetail = L(() => import('./pages/admin/Trainers.jsx').then((m) => ({ default: m.TrainerDetail })));
const AdminVideos = L(() => import('./pages/admin/Monitoring.jsx').then((m) => ({ default: m.AdminVideos })));
const AdminQuizzes = L(() => import('./pages/admin/QuizzesAssignments.jsx'));
const Activity = L(() => import('./pages/admin/Monitoring.jsx').then((m) => ({ default: m.Activity })));
const ChatMonitor = L(() => import('./pages/admin/ChatMonitor.jsx'));
const Reports = L(() => import('./pages/admin/Reports.jsx'));
const AdminNotifications = L(() => import('./pages/admin/AdminNotifications.jsx'));
const Certificates = L(() => import('./pages/admin/Certificates.jsx'));
const LiveClasses = L(() => import('./pages/shared/LiveClasses.jsx'));
const Chat = L(() => import('./pages/shared/Chat.jsx'));
const Notifications = L(() => import('./pages/shared/NotificationsPage.jsx'));
const Profile = L(() => import('./pages/shared/Profile.jsx'));
const StudentProgress = L(() => import('./pages/shared/StudentProgress.jsx'));
const TDash = L(() => import('./pages/trainer/Dashboard.jsx'));
const TCourses = L(() => import('./pages/trainer/Courses.jsx').then((m) => ({ default: m.MyCourses })));
const TCourse = L(() => import('./pages/trainer/Courses.jsx').then((m) => ({ default: m.CourseDetail })));
const TStudents = L(() => import('./pages/trainer/Students.jsx'));
const TVideos = L(() => import('./pages/trainer/Videos.jsx'));
const TQuizzes = L(() => import('./pages/trainer/Quizzes.jsx'));
const TMaterials = L(() => import('./pages/trainer/Materials.jsx'));
const TResults = L(() => import('./pages/trainer/Results.jsx'));
const SDash = L(() => import('./pages/student/Dashboard.jsx'));
const SCourses = L(() => import('./pages/student/Courses.jsx').then((m) => ({ default: m.StudentCourses })));
const SVideos = L(() => import('./pages/student/MyVideos.jsx'));
const SQuizzes = L(() => import('./pages/student/Quizzes.jsx'));
const SMaterials = L(() => import('./pages/student/Misc.jsx').then((m) => ({ default: m.StudentMaterials })));
const SPerf = L(() => import('./pages/student/Performance.jsx'));
const SCerts = L(() => import('./pages/student/Misc.jsx').then((m) => ({ default: m.StudentCertificates })));
const Learn = L(() => import('./pages/student/Learn.jsx'));
const SpecialUploadLayout = L(() => import('./pages/specialUpload/SpecialUploadLayout.jsx'));
const SpecialUploadDashboard = L(() => import('./pages/specialUpload/SpecialUploadDashboard.jsx'));
const SpecialCourseVideos = L(() => import('./pages/specialUpload/SpecialCourseVideos.jsx'));

const roleHome = (role) => (role === 'SPECIAL_UPLOAD_TRAINER' ? '/special-upload/dashboard' : `/${role}`);

function Guard({ role, children }) {
  const { user, booting } = useAuth();
  const loc = useLocation();
  if (booting) return <PageLoader label="Loading your workspace…" />;
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  if (user.role !== role) return <Navigate to={roleHome(user.role)} replace />;
  return children;
}
const NotFound = () => { const { user } = useAuth(); return <Navigate to={user ? roleHome(user.role) : '/login'} replace />; };

function AppRoutes() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<LandingPage />} />
        <Route path="/courses" element={<CoursesPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/why-choose-us" element={<WhyChoosePage />} />
        <Route path="/bootcamp" element={<BootcampPage />} />
        <Route path="/courses/:slug" element={<CoursePage />} />

        <Route path="/admin" element={<Guard role="admin"><PortalLayout role="admin" /></Guard>}>
          <Route index element={<Dashboard />} />
          <Route path="accounts" element={<Accounts />} />
          <Route path="teams" element={<Teams />} />
          <Route path="trainers" element={<TrainerList />} />
          <Route path="trainers/:id" element={<TrainerDetail />} />
          <Route path="students/:id" element={<StudentProgress role="admin" />} />
          <Route path="courses" element={<AdminCourses />} />
          <Route path="videos" element={<AdminVideos />} />
          <Route path="quizzes" element={<AdminQuizzes />} />
          <Route path="timetable" element={<LiveClasses role="admin" />} />
          <Route path="certificates" element={<Certificates />} />
          <Route path="chat" element={<ChatMonitor />} />
          <Route path="notifications" element={<AdminNotifications />} />
          <Route path="reports" element={<Reports />} />
          <Route path="activity" element={<Activity />} />
          <Route path="profile" element={<Profile role="admin" />} />
        </Route>

        <Route path="/trainer" element={<Guard role="trainer"><PortalLayout role="trainer" /></Guard>}>
          <Route index element={<TDash />} />
          <Route path="courses" element={<TCourses />} />
          <Route path="courses/:id" element={<TCourse />} />
          <Route path="videos" element={<TVideos />} />
          <Route path="quizzes" element={<TQuizzes />} />
          <Route path="materials" element={<TMaterials />} />
          <Route path="students" element={<TStudents />} />
          <Route path="students/:id" element={<StudentProgress role="trainer" />} />
          <Route path="results" element={<TResults />} />
          <Route path="live" element={<LiveClasses role="trainer" />} />
          <Route path="chat" element={<Chat role="trainer" />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="profile" element={<Profile role="trainer" />} />
        </Route>

        <Route path="/student/learn/:courseId/:videoId?" element={<Guard role="student"><Learn /></Guard>} />
        <Route path="/student" element={<Guard role="student"><PortalLayout role="student" /></Guard>}>
          <Route index element={<SDash />} />
          <Route path="courses" element={<SCourses />} />
          <Route path="videos" element={<SVideos />} />
          <Route path="quizzes" element={<SQuizzes />} />
          <Route path="materials" element={<SMaterials />} />
          <Route path="live" element={<LiveClasses role="student" />} />
          <Route path="performance" element={<SPerf />} />
          <Route path="certificates" element={<SCerts />} />
          <Route path="chat" element={<Chat role="student" />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="profile" element={<Profile role="student" />} />
        </Route>

        <Route path="/special-upload" element={<Guard role="SPECIAL_UPLOAD_TRAINER"><SpecialUploadLayout /></Guard>}>
          <Route index element={<Navigate to="/special-upload/dashboard" replace />} />
          <Route path="dashboard" element={<SpecialUploadDashboard />} />
          <Route path="courses/:courseId" element={<SpecialCourseVideos />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="profile" element={<Profile role="SPECIAL_UPLOAD_TRAINER" />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <ConfirmProvider>
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        </ConfirmProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
