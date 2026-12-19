import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import Layout  from './components/layout/Layout'
import LandingPage from './pages/LandingPage'
import { LoginPage, RegisterPage } from './pages/auth/AuthPages'
import ForgotPassword from './pages/auth/ForgotPassword'
import ChangePassword from './pages/auth/ChangePassword'
import StudentDashboard from './pages/student/StudentDashboard'
import StudentMaterials from './pages/student/StudentMaterials'
import StudentTests from './pages/student/StudentTests'
import StudentResults from './pages/student/StudentResults'
import ChatPage from './pages/student/ChatPage'
import Resume from './pages/student/Resume'
import StaffDashboard from './pages/staff/StaffDashboard'
import StaffMaterials from './pages/staff/StaffMaterials'
import StaffTests from './pages/staff/StaffTests'
import StaffResults from './pages/staff/StaffResults'
import AdminDashboard from './pages/admin/AdminDashboard'
import AdminStaff from './pages/admin/AdminStaff'
import AdminStudents from './pages/admin/AdminStudents'
import AdminMaterials from './pages/admin/AdminMaterials'
import AdminTests from './pages/admin/AdminTests'
import AdminResults from './pages/admin/AdminResults'
import AdminLogs from './pages/admin/AdminLogs'
import AdminLogin from './pages/admin/AdminLogin'
import toast from 'react-hot-toast'
import { useNavigate } from 'react-router-dom'
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import Ai from './pages/DeptContent/Ai'
import EEE from './pages/DeptContent/EEE'
import { PLACEMENT_ALLOWED_DEPARTMENT_IDS, PLACEMENT_ALLOWED_DEPARTMENTS } from './common'

function ProtectedRoute({ children, role, requirePlacementDept = false }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) return <LoadingScreen />

  const hasAdminToken = !!sessionStorage.getItem('adminToken') || user?.role === 'admin'

  // Admin Security - Requires JWT token from session storage or admin user
  if (role === 'admin') {
    if (hasAdminToken) {
      return children
    }
    return <Navigate to="/admin-login" replace />
  }

  // Universal Protected Route (when role is undefined or null):
  // If in admin mode, allow admin to access universal routes (settings, change-password, etc.)
  if (!role && hasAdminToken) {
    return children
  }

  if (!user) return <Navigate to="/login" replace />

  // Normal role checks
  if (role && user.role !== role) {
    const redirect = user.role === 'staff' ? '/staff' : user.role === 'admin' ? '/admin' : '/student'
    return <Navigate to={redirect} replace />
  }

  // Department check for placement module (Departments 1, 2, 3, 4 only)
  if (requirePlacementDept) {
    const userDeptId = Number(user?.departmentId || user?.DepartmentId || user?.deptId || user?.DeptId)
    const userDeptName = user?.department || user?.Department || user?.departmentName || ''
    const isAllowed = PLACEMENT_ALLOWED_DEPARTMENT_IDS.includes(userDeptId) || PLACEMENT_ALLOWED_DEPARTMENTS.includes(userDeptName)
    if (!isAllowed) {
      toast.error('Placement module is restricted to departments: CSE, CSBS, AIDS, and IT (Depts 1-4).', { id: 'placement-restricted' })
      return <Navigate to="/student" replace />
    }
  }

  return children
}

function LoadingScreen() {
  return (
    <div className="min-h-screen bg-ink-950 flex items-center justify-center p-6">
      <div className="w-10 h-10 border-3 border-lime-400 border-t-transparent rounded-full animate-spin" />
    </div>
  )
}



import { Helmet } from 'react-helmet-async'

const routeTitles = {
  '/': 'Home',
  '/login': 'Login',
  '/register': 'Register',
  '/forgot-password': 'Forgot Password',
  '/admin-login': 'Admin Login',
  '/student': 'Student Dashboard',
  '/student/materials': 'Materials',
  '/student/tests': 'Tests',
  '/student/results': 'Results',
  '/student/chat': 'Chat',
  '/staff': 'Staff Dashboard',
  '/staff/materials': 'Materials',
  '/staff/tests': 'Tests',
  '/staff/results': 'Results',
  '/staff/chat': 'Chat',
  '/admin': 'Admin Dashboard',
  '/admin/staff': 'Staff Management',
  '/admin/students': 'Student Management',
  '/admin/materials': 'Materials Management',
  '/admin/tests': 'Tests Management',
  '/admin/results': 'Results Management',
  '/admin/logs': 'System & Application Logs',
  '/admin/settings': 'Settings',
  '/student/placement/on-campus': 'On-Campus Placement Rounds',
  '/student/placement/off-campus': 'Off-Campus Placement Preparation',
  '/student/placement/aptitude-test': 'Online Aptitude Test',
  '/student/placement/registration': 'Registration Round Guide',
  '/student/placement/group-discussion': 'Group Discussion Preparation',
  '/student/placement/coding-rounds': 'Coding Rounds & DSA Preparation',
  '/student/placement/technical-interview': 'Technical Interview Preparation',
  '/student/placement/managerial-interview': 'Managerial Interview Preparation',
  '/student/placement/hr-interview': 'HR Interview Preparation',
  '/student/resume': 'Resume Templates',
}

function DynamicTitle() {
  const location = useLocation()
  const currentTitle = routeTitles[location.pathname] || ''
  const pageTitle = currentTitle ? `${currentTitle} | Academic Hub` : 'Academic Hub'

  return (
    <Helmet>
      <title>{pageTitle}</title>
    </Helmet>
  )
}

import Settings from './pages/settings/Settings'
import EditProfile from './pages/settings/EditProfile'
import MechEnggSyllabus from './pages/DeptContent/Mech'
import CivilEnggTopics from './pages/DeptContent/Civil'
import PlacementOnCampus from './pages/student/PlacementOnCampus'
import PlacementOffCampus from './pages/student/PlacementOffCampus'
import Rounds from './pages/student/Rounds'
import RegisterRounds from './pages/student/RegisterRounds'
import CodingRounds from './pages/student/CodingRounds'
import PlacementRoundGuide from './pages/student/PlacementRoundGuide'

function AppRoutes() {
  const { user, loading } = useAuth()
  const hasAdminToken = !!sessionStorage.getItem('adminToken')
  const navigate = useNavigate()
  
  useEffect(() => {
    let timeoutId

    const resetTimer = () => {
      clearTimeout(timeoutId)
      // Only set timer if admin is logged in and actively on an admin route
      if (sessionStorage.getItem('adminToken') && window.location.pathname.startsWith('/admin')) {
        timeoutId = setTimeout(() => {
          sessionStorage.removeItem('adminToken')
          toast.error('Admin session expired due to inactivity')
          window.location.href = '/admin-login'
        }, 15 * 60 * 1000) // 15 mins
      }
    }

    // List of events to listen to
    const events = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart']
    events.forEach(event => document.addEventListener(event, resetTimer))
    resetTimer()

    return () => {
      clearTimeout(timeoutId)
      events.forEach(event => document.removeEventListener(event, resetTimer))
    }
  }, [])

  if (loading) return <LoadingScreen />

  const homeRedirect = user?.role === 'staff' ? '/staff' : user?.role === 'admin' ? '/admin' : '/student'

  // If admin mode is active, lock all public/unrelated routes back to /admin
  const adminGuard = (element) => hasAdminToken ? <Navigate to="/admin" replace /> : element

  return (
    <>
      <DynamicTitle />
      <Routes>
        {/* Public — blocked when admin mode is active */}
        <Route path="/" element={adminGuard(user ? <Navigate to={homeRedirect} replace /> : <LandingPage />)} />
        <Route path="/login" element={adminGuard(user ? <Navigate to={homeRedirect} replace /> : <LoginPage />)} />
        <Route path="/register" element={adminGuard(user ? <Navigate to={homeRedirect} replace /> : <RegisterPage />)} />
        <Route path="/forgot-password" element={adminGuard(user ? <Navigate to={homeRedirect} replace /> : <ForgotPassword />)} />
        <Route path="/admin-login" element={<AdminLogin />} />

        {/* Student routes */}
        <Route path="/student" element={<ProtectedRoute role="student"><Layout><StudentDashboard /></Layout></ProtectedRoute>} />
        <Route path="/student/materials" element={<ProtectedRoute role="student"><Layout><StudentMaterials /></Layout></ProtectedRoute>} />
        <Route path="/student/tests" element={<ProtectedRoute role="student"><Layout><StudentTests /></Layout></ProtectedRoute>} />
        <Route path="/student/results" element={<ProtectedRoute role="student"><Layout><StudentResults /></Layout></ProtectedRoute>} />
        <Route path="/student/chat" element={<ProtectedRoute role="student"><Layout><ChatPage /></Layout></ProtectedRoute>} />
        <Route path="/student/ai" element={<ProtectedRoute role="student"><Layout><Ai /></Layout></ProtectedRoute>} />
        <Route path="/student/eee" element={<ProtectedRoute role="student"><Layout><EEE /></Layout></ProtectedRoute>} />
        <Route path="/student/mech" element={<ProtectedRoute role="student"><Layout><MechEnggSyllabus /></Layout></ProtectedRoute>} />
        <Route path="/student/civil" element={<ProtectedRoute role="student"><Layout><CivilEnggTopics /></Layout></ProtectedRoute>} />
        <Route path="/student/placement" element={<ProtectedRoute role="student" requirePlacementDept={true}><Navigate to="/student/placement/on-campus" replace /></ProtectedRoute>} />
        <Route path="/student/placement/on-campus" element={<ProtectedRoute role="student" requirePlacementDept={true}><Layout><Rounds /></Layout></ProtectedRoute>} />
        <Route path="/student/placement/off-campus" element={<ProtectedRoute role="student" requirePlacementDept={true}><Layout><PlacementOffCampus /></Layout></ProtectedRoute>} />
        <Route path="/student/placement/aptitude-test" element={<ProtectedRoute role="student" requirePlacementDept={true}><Layout><PlacementOnCampus /></Layout></ProtectedRoute>} />
        <Route path="/student/placement/registration" element={<ProtectedRoute role="student" requirePlacementDept={true}><Layout><RegisterRounds /></Layout></ProtectedRoute>} />
        <Route path="/student/placement/group-discussion" element={<ProtectedRoute role="student" requirePlacementDept={true}><Layout><PlacementRoundGuide roundKey="group-discussion" /></Layout></ProtectedRoute>} />
        <Route path="/student/placement/coding-rounds" element={<ProtectedRoute role="student" requirePlacementDept={true}><Layout><CodingRounds /></Layout></ProtectedRoute>} />
        <Route path="/student/placement/technical-interview" element={<ProtectedRoute role="student" requirePlacementDept={true}><Layout><PlacementRoundGuide roundKey="technical-interview" /></Layout></ProtectedRoute>} />
        <Route path="/student/placement/managerial-interview" element={<ProtectedRoute role="student" requirePlacementDept={true}><Layout><PlacementRoundGuide roundKey="managerial-interview" /></Layout></ProtectedRoute>} />
        <Route path="/student/placement/hr-interview" element={<ProtectedRoute role="student" requirePlacementDept={true}><Layout><PlacementRoundGuide roundKey="hr-interview" /></Layout></ProtectedRoute>} />
        <Route path="/student/resume" element={<ProtectedRoute role="student"><Layout><Resume /></Layout></ProtectedRoute>} />

        {/* Staff routes */}
        <Route path="/staff" element={<ProtectedRoute role="staff"><Layout><StaffDashboard /></Layout></ProtectedRoute>} />
        <Route path="/staff/materials" element={<ProtectedRoute role="staff"><Layout><StaffMaterials /></Layout></ProtectedRoute>} />
        <Route path="/staff/tests" element={<ProtectedRoute role="staff"><Layout><StaffTests /></Layout></ProtectedRoute>} />
        <Route path="/staff/results" element={<ProtectedRoute role="staff"><Layout><StaffResults /></Layout></ProtectedRoute>} />
        <Route path="/staff/chat" element={<ProtectedRoute role="staff"><Layout><ChatPage /></Layout></ProtectedRoute>} />

        {/* Admin routes */}
        <Route path="/admin" element={<ProtectedRoute role="admin"><Layout><AdminDashboard /></Layout></ProtectedRoute>} />
        <Route path="/admin/staff" element={<ProtectedRoute role="admin"><Layout><AdminStaff /></Layout></ProtectedRoute>} />
        <Route path="/admin/students" element={<ProtectedRoute role="admin"><Layout><AdminStudents /></Layout></ProtectedRoute>} />
        <Route path="/admin/materials" element={<ProtectedRoute role="admin"><Layout><AdminMaterials /></Layout></ProtectedRoute>} />
        <Route path="/admin/tests" element={<ProtectedRoute role="admin"><Layout><AdminTests /></Layout></ProtectedRoute>} />
        <Route path="/admin/results" element={<ProtectedRoute role="admin"><Layout><AdminResults /></Layout></ProtectedRoute>} />
        <Route path="/admin/logs" element={<ProtectedRoute role="admin"><Layout><AdminLogs /></Layout></ProtectedRoute>} />
        <Route path="/admin/settings" element={<ProtectedRoute role="admin"><Layout><Settings /></Layout></ProtectedRoute>} />
        
        {/* Universal Protected Routes */}
        <Route path="/change-password" element={<ProtectedRoute><Layout><ChangePassword /></Layout></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><Layout><Settings /></Layout></ProtectedRoute>} />
        <Route path="/profile/edit" element={<ProtectedRoute><Layout><EditProfile /></Layout></ProtectedRoute>} />

        {/* Catch-all — also redirects to /admin if admin mode is on */}
        <Route path="*" element={hasAdminToken ? <Navigate to="/admin" replace /> : <Navigate to="/" replace />} />
      </Routes>
    </>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
          <Toaster
            position="top-right"
            toastOptions={{
              duration: 4000,
              className: 'default-toaster',
              style: {
                background: 'rgb(var(--ink-800))',
                color: 'rgb(var(--ink-100))',
                border: '1px solid rgb(var(--ink-700))',
                borderRadius: '12px',
                fontSize: '14px',
              },
              success: { iconTheme: { primary: 'rgb(var(--lime-300))', secondary: 'rgb(var(--ink-950))' } },
              error: { iconTheme: { primary: 'rgb(var(--red-400))', secondary: 'rgb(var(--ink-950))' } },
            }}
          />
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  )
}