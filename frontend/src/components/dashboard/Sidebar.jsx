import { useEffect, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  UsersRound,
  GraduationCap,
  UserRound,
  FolderOpen,
  ClipboardList,
  AlertTriangle,
  History,
  ChartNoAxesColumn,
  Mail,
  Search,
  Lightbulb,
  LogOut,
  Settings,
  UserCheck,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";

import { useAuth } from "../../context/AuthContext";
import kietLogo from "../../assets/logo.png";
import { getInitials, resolveAvatarSrc } from "../../utils/avatar";
import formatStatusLabel from "../../utils/formatLabel";

const navigation = {
  ADMIN: [
    { name: "Dashboard", path: "/admin/dashboard", icon: LayoutDashboard },
    { name: "Student Management", path: "/admin/students", icon: Users },
    { name: "Faculty Management", path: "/admin/faculty", icon: GraduationCap },
    { name: "Team Management", path: "/admin/teams", icon: UsersRound },
    { name: "Alumni Management", path: "/admin/alumni", icon: UserRound },
    { name: "Project Ideas", path: "/admin/projects", icon: FolderOpen },
    { name: "Assign Project", path: "/admin/assignments", icon: UserCheck },
    { name: "Project Allocations", path: "/admin/allocations", icon: ClipboardList },
    { name: "Student Concerns", path: "/admin/concerns", icon: AlertTriangle },
    { name: "Email Invitations", path: "/admin/invitations", icon: Mail },
    { name: "Reports", path: "/admin/reports", icon: ChartNoAxesColumn },
    { name: "System Settings", path: "/admin/settings", icon: Settings },
  ],

  FACULTY: [
    { name: "Dashboard", path: "/faculty/dashboard", icon: LayoutDashboard },
    { name: "Project Ideas", path: "/faculty/projects", icon: FolderOpen },
    { name: "Project Assignment", path: "/faculty/assignments", icon: ClipboardList },
    { name: "Student Concerns", path: "/faculty/concerns", icon: AlertTriangle },
    { name: "Project Allocation History", path: "/faculty/history", icon: History },
    { name: "Reports", path: "/faculty/reports", icon: ChartNoAxesColumn },
    { name: "Profile", path: "/faculty/profile", icon: UserRound },
  ],

  STUDENT: [
    { name: "Dashboard", path: "/student/dashboard", icon: LayoutDashboard },
    { name: "Team Formation", path: "/student/team", icon: UsersRound },
    { name: "Browse Projects", path: "/student/projects", icon: Search },
    { name: "Submit Project Idea", path: "/student/submit-idea", icon: Lightbulb },
    { name: "Raise Concern", path: "/student/concerns", icon: AlertTriangle },
    { name: "Profile", path: "/student/profile", icon: UserRound },
  ],
};

const roleLabels = {
  ADMIN: "Admin",
  FACULTY: "Faculty",
  STUDENT: "Student",
};

function Sidebar({
  isOpen = false,
  onClose,
  collapsed = false,
  onToggleCollapse,
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [failedAvatarUrl, setFailedAvatarUrl] = useState("");

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose?.();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!user) return null;

  const menuItems = navigation[user.role] || [];
  const roleLabel = roleLabels[user.role] || formatStatusLabel(user.role);
  const avatarSrc = resolveAvatarSrc(user.avatarUrl);
  const showAvatarImg = Boolean(avatarSrc && failedAvatarUrl !== avatarSrc);
  const initials = getInitials(user.name, "U");

  const handleLogout = async () => {
    try {
      await logout();
      onClose?.();
      navigate("/", { replace: true });
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  return (
    <>
      {/* Mobile / Tablet Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-[1px] transition-opacity lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Sidebar navigation"
        className={`fixed inset-y-0 left-0 z-50 flex h-full shrink-0 flex-col border-r border-slate-200 bg-white transition-all duration-200 ease-in-out lg:static lg:translate-x-0 lg:shadow-none ${
          isOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"
        } ${collapsed ? "w-[232px] lg:w-[76px]" : "w-[232px] max-w-[85vw]"}`}
      >
        {/* Branding */}
        <div
          className={`relative flex h-16 shrink-0 items-center border-b border-slate-200 lg:h-[76px] ${
            collapsed
              ? "justify-start px-3 lg:justify-start lg:px-3"
              : "justify-center px-11"
          }`}
        >
          <img
            src={kietLogo}
            alt="KIET University"
            className={
              collapsed
                ? "h-9 w-auto max-w-[52px] shrink-0 object-contain object-left"
                : "h-11 w-auto max-w-[144px] shrink-0 object-contain"
            }
          />

          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 lg:hidden"
          >
            <X size={20} />
          </button>

          {!collapsed && onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 lg:inline-flex"
            >
              <ChevronLeft size={17} />
            </button>
          )}
        </div>

        {collapsed && onToggleCollapse && (
          <div className="hidden justify-center border-b border-slate-100 py-2 lg:flex">
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <ChevronRight size={17} />
            </button>
          </div>
        )}

        {/* User Information */}
        {collapsed ? (
          <div className="hidden justify-center px-2 py-3 lg:flex">
            <div
              title={`${user.name} (${roleLabel})`}
              className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border border-blue-200 bg-[#E8EEFC] text-sm font-semibold text-[#23418F]"
            >
              {showAvatarImg ? (
                <img
                  src={avatarSrc}
                  alt={user.name || "User"}
                  onError={() => setFailedAvatarUrl(avatarSrc)}
                  className="h-full w-full object-cover"
                />
              ) : (
                initials
              )}
            </div>
          </div>
        ) : (
          <div className="px-3.5 py-4">
            <div className="flex items-center gap-3 rounded-xl border border-blue-100 bg-[#F7F9FE] p-3">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-blue-200 bg-[#E8EEFC] text-base font-semibold text-[#23418F]">
                {showAvatarImg ? (
                  <img
                    src={avatarSrc}
                    alt={user.name || "User"}
                    onError={() => setFailedAvatarUrl(avatarSrc)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  initials
                )}
              </div>

              <div className="min-w-0">
                <h2 className="truncate text-[13px] font-semibold text-slate-900">
                  {user.name}
                </h2>
                <p className="truncate text-[11px] text-slate-500">
                  {roleLabel}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Navigation */}
        <nav className={`flex-1 space-y-1 overflow-y-auto px-2.5 ${collapsed ? "py-3" : ""}`}>
          {menuItems.map((item) => {
            const Icon = item.icon;

            return (
              <NavLink
                key={item.path}
                to={item.path}
                title={collapsed ? item.name : undefined}
                onClick={() => onClose?.()}
                className={({ isActive }) =>
                  `relative flex items-center rounded-lg text-[13px] font-medium transition-colors ${
                    collapsed
                      ? "justify-center px-2 py-2.5"
                      : "gap-2.5 px-3 py-2.5"
                  } ${
                    isActive
                      ? "bg-[#EDF3FF] text-[#23418F]"
                      : "text-slate-600 hover:bg-slate-50 hover:text-[#23418F]"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span className="absolute left-0 top-1/2 h-8 w-1 -translate-y-1/2 rounded-r-full bg-[#23418F]" />
                    )}

                    <Icon width={18} height={18} strokeWidth={1.8} className="shrink-0" />
                    {!collapsed && <span className="truncate">{item.name}</span>}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Logout and Footer */}
        <div className="border-t border-slate-200 px-3 py-4">
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            className={`flex w-full items-center rounded-lg text-sm font-medium text-slate-600 transition-colors hover:bg-red-50 hover:text-red-600 ${
              collapsed ? "justify-center p-2.5" : "gap-3 px-4 py-2.5 text-left"
            }`}
          >
            <LogOut size={18} />
            {!collapsed && <span>Sign out</span>}
          </button>
          {!collapsed && (
            <p className="mt-2 text-center text-[11px] text-slate-400">
              ProjectHub v1.0.0
            </p>
          )}
        </div>
      </aside>
    </>
  );
}

export default Sidebar;
