import { useEffect, useRef, useState } from "react";
import { Bell, CheckCheck, Megaphone, Menu, Trash2 } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import {
  deleteNotificationById,
  getMyNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from "../../services/notificationService";

const pageTitles = {
  "/admin/dashboard": "Dashboard",
  "/faculty/dashboard": "Dashboard",
  "/student/dashboard": "Dashboard",

  "/admin/students": "Student Management",
  "/admin/faculty": "Faculty Management",
  "/admin/teams": "Team Management",
  "/admin/alumni": "Alumni Management",
  "/admin/alumni/directory": "Alumni Directory",
  "/admin/assignments": "Assign Project",
  "/admin/projects": "Project Ideas",
  "/admin/allocations": "Project Allocations",
  "/admin/concerns": "Student Concerns",
  "/admin/invitations": "Email Invitations",
  "/admin/reports": "Reports",
  "/admin/settings": "System Settings",

  "/faculty/projects": "Project Ideas",
  "/faculty/assignments": "Project Assignment",
  "/faculty/concerns": "Student Concerns",
  "/faculty/history": "Project Allocation History",
  "/faculty/reports": "Reports",
  "/faculty/profile": "Profile",

  "/student/team": "Team Formation",
  "/student/projects": "Browse Projects",
  "/student/submit-idea": "Submit Project Idea",
  "/student/concerns": "Raise Concern",
  "/student/profile": "Profile",
};

function formatRelativeTime(dateInput) {
  if (!dateInput) return "";
  const diffMs = Date.now() - new Date(dateInput).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function Topbar({ onMenuClick, isSidebarOpen = false }) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [openNotifications, setOpenNotifications] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const dropdownRef = useRef(null);

  const currentPage =
    pageTitles[location.pathname] ||
    (/^\/(admin|faculty|student)\/projects\/\d+/.test(location.pathname)
      ? "Project Details"
      : "Dashboard");

  const loadNotifications = async () => {
    if (!user) return;
    try {
      setLoadingNotifications(true);
      const data = await getMyNotifications({ limit: 15 });
      setNotifications(data.notifications || []);
      setUnreadCount(Number(data.unreadCount || 0));
    } catch (error) {
      console.error("Failed to fetch notifications:", error);
    } finally {
      setLoadingNotifications(false);
    }
  };

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    const syncNotifications = () => {
      getMyNotifications({ limit: 15 })
        .then((data) => {
          if (!active) return;
          setNotifications(data.notifications || []);
          setUnreadCount(Number(data.unreadCount || 0));
        })
        .catch(() => {});
    };

    syncNotifications();
    window.addEventListener("projecthub:notifications-updated", syncNotifications);
    return () => {
      active = false;
      window.removeEventListener("projecthub:notifications-updated", syncNotifications);
    };
  }, [user?.id]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setOpenNotifications(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleToggleDropdown = () => {
    const nextState = !openNotifications;
    setOpenNotifications(nextState);
    if (nextState) {
      loadNotifications();
    }
  };

  const handleMarkRead = async (notif) => {
    if (notif.is_read) return;
    try {
      await markNotificationAsRead(notif.id);
      setNotifications((prev) =>
        prev.map((item) =>
          item.id === notif.id ? { ...item, is_read: true } : item
        )
      );
      setUnreadCount((prev) => Math.max(prev - 1, 0));
    } catch (error) {
      console.error("Failed to mark notification read:", error);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsAsRead();
      setNotifications((prev) => prev.map((item) => ({ ...item, is_read: true })));
      setUnreadCount(0);
    } catch (error) {
      console.error("Failed to mark all notifications read:", error);
    }
  };

  const handleDeleteNotification = async (e, id, wasUnread) => {
    e.stopPropagation();
    try {
      await deleteNotificationById(id);
      setNotifications((prev) => prev.filter((item) => item.id !== id));
      if (wasUnread) {
        setUnreadCount((prev) => Math.max(prev - 1, 0));
      }
    } catch (error) {
      console.error("Failed to delete notification:", error);
    }
  };

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6 lg:h-[76px] lg:px-8">
      {/* Left: Mobile Menu Toggle + Breadcrumb */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Open navigation menu"
          aria-expanded={isSidebarOpen}
          className="-ml-1 inline-flex shrink-0 items-center justify-center rounded-lg p-2 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 lg:hidden"
        >
          <Menu size={22} />
        </button>

        <div className="flex min-w-0 items-center text-sm">
          <span className="truncate font-semibold text-slate-800">{currentPage}</span>
        </div>
      </div>

      {/* Right Section */}
      <div className="flex shrink-0 items-center gap-3 sm:gap-5 md:gap-7">
        {/* Notification */}
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            aria-label="Notifications"
            onClick={handleToggleDropdown}
            className="relative rounded-full p-2 text-slate-600 transition hover:bg-slate-100"
          >
            <Bell size={23} strokeWidth={1.8} />

            {unreadCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-[20px] items-center justify-center rounded-full border-2 border-white bg-red-500 px-1 text-[10px] font-bold text-white">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </button>

          {openNotifications && (
            <div className="absolute -right-14 z-50 mt-3 w-[calc(100vw-2rem)] max-w-96 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl sm:right-0 sm:w-96">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Notifications
                  </h3>
                  <p className="text-xs text-slate-500">
                    {unreadCount} unread
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#23418F] hover:bg-[#EDF3FF]"
                    >
                      <CheckCheck size={14} />
                      Mark all read
                    </button>
                  )}

                  {user?.role === "ADMIN" && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenNotifications(false);
                        navigate("/admin/settings");
                      }}
                      title="Broadcast Notification"
                      className="inline-flex items-center gap-1 rounded-lg bg-[#EDF3FF] px-2 py-1 text-xs font-medium text-[#23418F] hover:bg-blue-100"
                    >
                      <Megaphone size={13} />
                      Broadcast
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                {loadingNotifications && notifications.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    Loading notifications...
                  </div>
                ) : notifications.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    You have no notifications yet.
                  </div>
                ) : (
                  notifications.map((notif) => (
                    <div
                      key={notif.id}
                      onClick={() => handleMarkRead(notif)}
                      className={`group flex cursor-pointer items-start justify-between gap-3 px-4 py-3 transition hover:bg-slate-50 ${
                        !notif.is_read ? "bg-[#F7F9FE]" : "bg-white"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          {!notif.is_read && (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-[#23418F]" />
                          )}
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {notif.title}
                          </p>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                          {notif.message}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          {formatRelativeTime(notif.created_at)}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={(e) =>
                          handleDeleteNotification(e, notif.id, !notif.is_read)
                        }
                        aria-label="Delete notification"
                        className="rounded p-1 text-slate-400 opacity-0 transition hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

export default Topbar;
