import { LayoutGrid, LayoutDashboard, UsersRound, GraduationCap, BookOpen, Video, ListChecks, CalendarDays, Award, MessageSquare, Bell, FileBarChart, BarChart3, History, FileText, Radio, ClipboardList, LineChart, PlayCircle, FolderOpen, UserCog, Users } from 'lucide-react';

export const NAV = {
  admin: {
    label: 'Admin', base: '/admin',
    sections: [
      {
        title: 'Main',
        items: [
          { to: '/admin', label: 'Dashboard', icon: LayoutGrid, end: true },
          { to: '/admin/accounts', label: 'Accounts', icon: UserCog },
          { to: '/admin/teams', label: 'Teams', icon: UsersRound },
          { to: '/admin/trainers', label: 'Trainers', icon: GraduationCap },
          { to: '/admin/courses', label: 'Courses', icon: BookOpen },
          { to: '/admin/videos', label: 'Course Videos', icon: Video },
          { to: '/admin/quizzes', label: 'Quizzes & Assignments', icon: ListChecks },
          { to: '/admin/timetable', label: 'Timetable', icon: CalendarDays },
          { to: '/admin/certificates', label: 'Certificates', icon: Award },
          { to: '/admin/chat', label: 'Chat Monitoring', icon: MessageSquare },
          { to: '/admin/notifications', label: 'Notifications', icon: Bell },
          { to: '/admin/reports', label: 'Reports', icon: FileBarChart },
        ],
      },
    ],
  },
  trainer: {
    label: 'Trainer', base: '/trainer',
    sections: [
      { title: 'Overview', items: [{ to: '/trainer', label: 'Dashboard', icon: LayoutGrid, end: true }] },
      { title: 'Teaching', items: [{ to: '/trainer/courses', label: 'My Courses', icon: BookOpen }, { to: '/trainer/videos', label: 'Videos & Quizzes', icon: Video }, { to: '/trainer/quizzes', label: 'Quizzes & Assignments', icon: ListChecks }, { to: '/trainer/materials', label: 'Study Materials', icon: FolderOpen }] },
      { title: 'Learners', items: [{ to: '/trainer/students', label: 'My Students', icon: Users }, { to: '/trainer/results', label: 'Results', icon: LineChart }] },
      { title: 'Engage', items: [{ to: '/trainer/live', label: 'Live Classes', icon: Radio }, { to: '/trainer/chat', label: 'Chat', icon: MessageSquare, badge: 'chat' }] },
    ],
  },
  student: {
    label: 'Student', base: '/student',
    sections: [
      { title: 'Overview', items: [{ to: '/student', label: 'Dashboard', icon: LayoutGrid, end: true }] },
      { title: 'Learning', items: [{ to: '/student/courses', label: 'My Courses', icon: BookOpen }, { to: '/student/videos', label: 'My Videos', icon: PlayCircle }, { to: '/student/quizzes', label: 'Quizzes & Assignments', icon: ClipboardList }, { to: '/student/materials', label: 'Study Materials', icon: FileText }] },
      { title: 'Live & Progress', items: [{ to: '/student/live', label: 'Live Classes', icon: Radio }, { to: '/student/performance', label: 'My Performance', icon: LineChart }, { to: '/student/certificates', label: 'My Certificates', icon: Award }] },
      { title: 'Connect', items: [{ to: '/student/chat', label: 'Chat with Trainer', icon: MessageSquare, badge: 'chat' }] },
    ],
  },
};
