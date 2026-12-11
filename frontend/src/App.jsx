import { Suspense, lazy } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute";
import DashboardLayout from "./components/dashboard/DashboardLayout";
import { AuthProvider } from "./context/AuthContext";

const Login = lazy(() => import("./pages/Login"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const AdminDashboard = lazy(() => import("./pages/dashboards/AdminDashboard"));
const FacultyDashboard = lazy(() => import("./pages/dashboards/FacultyDashboard"));
const StudentDashboard = lazy(() => import("./pages/dashboards/StudentDashboard"));
const FacultyProjectAssignment = lazy(() => import("./pages/allocations/FacultyProjectAssignment"));
const AllocationLedger = lazy(() => import("./pages/allocations/AllocationLedger"));
const DirectoryManagement = lazy(() => import("./pages/directory/DirectoryManagement"));
const TeamManagement = lazy(() => import("./pages/directory/TeamManagement"));
const FacultyProfile = lazy(() => import("./pages/directory/FacultyProfile"));
const StudentProfile = lazy(() => import("./pages/directory/StudentProfile"));
const ReportsAnalytics = lazy(() => import("./pages/admin/ReportsAnalytics"));
const SystemSettings = lazy(() => import("./pages/admin/SystemSettings"));
const StudentConcerns = lazy(() => import("./pages/student/concerns/StudentConcerns"));
const StudentTeamPage = lazy(() => import("./pages/student/StudentTeamPage"));
const StudentProjectSubmissionPage = lazy(
    () => import("./pages/student/StudentProjectSubmissionPage")
);
const FacultyConcerns = lazy(() => import("./pages/faculty/concerns/FacultyConcerns"));
const StudentMarketplace = lazy(() => import("./pages/project-ideas/StudentMarketplace"));
const ProjectManagement = lazy(() => import("./pages/project-ideas/ProjectManagement"));
const ProjectDetails = lazy(() => import("./pages/project-ideas/ProjectDetails"));
const AlumniDashboard = lazy(() => import("./components/alumni/AlumniDashboard"));
const AlumniDirectory = lazy(() => import("./components/alumni/AlumniDirectory"));
const EmailInvitations = lazy(() => import("./pages/alumni/EmailInvitations"));
const AlumniInvitationPage = lazy(() => import("./pages/alumni/AlumniInvitationPage"));

import "./App.css";

const PageFallback = () => (
    <div className="flex min-h-[240px] items-center justify-center p-8 text-sm text-slate-500">
        Loading...
    </div>
);

function App() {
    return (
        <BrowserRouter>
            <AuthProvider>
                <Suspense fallback={<PageFallback />}>
                    <Routes>
                        {/* Public Routes */}
                        <Route path="/" element={<Login />} />
                        <Route path="/reset-password" element={<ResetPassword />} />
                        <Route path="/forgot-password" element={<ForgotPassword />} />
                        <Route path="/alumni/invitation" element={<AlumniInvitationPage />} />

                        {/* Admin Routes */}
                        <Route element={<ProtectedRoute allowedRoles={["ADMIN"]} />}>
                            <Route element={<DashboardLayout />}>
                                <Route path="/admin/dashboard" element={<AdminDashboard />} />
                                <Route path="/admin/allocations" element={<AllocationLedger />} />
                                <Route
                                    path="/admin/students"
                                    element={<DirectoryManagement key="STUDENT" role="STUDENT" />}
                                />
                                <Route
                                    path="/admin/faculty"
                                    element={<DirectoryManagement key="FACULTY" role="FACULTY" />}
                                />
                                <Route path="/admin/teams" element={<TeamManagement />} />
                                <Route path="/admin/assignments" element={<FacultyProjectAssignment />} />
                                <Route path="/admin/concerns" element={<FacultyConcerns />} />
                                <Route path="/admin/alumni" element={<AlumniDirectory />} />
                                <Route path="/admin/alumni/dashboard" element={<AlumniDashboard />} />
                                <Route path="/admin/alumni/directory" element={<AlumniDirectory />} />
                                <Route path="/admin/invitations" element={<EmailInvitations />} />

                                {/* Project Ideas & Administration */}
                                <Route path="/admin/projects" element={<ProjectManagement role="ADMIN" />} />
                                <Route path="/admin/projects/:id" element={<ProjectDetails />} />
                                <Route path="/admin/reports" element={<ReportsAnalytics />} />
                                <Route path="/admin/settings" element={<SystemSettings />} />
                            </Route>
                        </Route>

                        {/* Faculty Routes */}
                        <Route element={<ProtectedRoute allowedRoles={["FACULTY"]} />}>
                            <Route element={<DashboardLayout />}>
                                <Route path="/faculty/dashboard" element={<FacultyDashboard />} />
                                <Route path="/faculty/projects" element={<ProjectManagement role="FACULTY" />} />
                                <Route path="/faculty/projects/:id" element={<ProjectDetails />} />
                                <Route path="/faculty/assignments" element={<FacultyProjectAssignment />} />
                                <Route path="/faculty/concerns" element={<FacultyConcerns />} />
                                <Route path="/faculty/history" element={<AllocationLedger />} />
                                <Route path="/faculty/reports" element={<ReportsAnalytics />} />
                                <Route path="/faculty/profile" element={<FacultyProfile />} />
                            </Route>
                        </Route>

                        {/* Student Routes */}
                        <Route element={<ProtectedRoute allowedRoles={["STUDENT"]} />}>
                            <Route element={<DashboardLayout />}>
                                <Route path="/student/dashboard" element={<StudentDashboard />} />
                                <Route path="/student/team" element={<StudentTeamPage />} />
                                <Route path="/student/projects" element={<StudentMarketplace />} />
                                <Route path="/student/projects/:id" element={<ProjectDetails />} />
                                <Route path="/student/submit-idea" element={<StudentProjectSubmissionPage />} />
                                <Route path="/student/concerns" element={<StudentConcerns />} />
                                <Route path="/student/profile" element={<StudentProfile />} />
                            </Route>
                        </Route>

                        {/* Unauthorized */}
                        <Route path="/unauthorized" element={<h1>403 - Access Denied</h1>} />
                    </Routes>
                </Suspense>
            </AuthProvider>
        </BrowserRouter>
    );
}

export default App;
