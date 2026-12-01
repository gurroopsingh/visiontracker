import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useSocket } from "../context/SocketContext.jsx";
import {
  getNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
} from "../services/notificationService.js";
import Spinner from "./Spinner.jsx";

const TYPE_STYLES = {
  match: { icon: "🤖", bg: "bg-violet-100 text-violet-700" },
  match_accepted: { icon: "✅", bg: "bg-emerald-100 text-emerald-700" },
  match_rejected: { icon: "✖️", bg: "bg-slate-100 text-slate-600" },
  recovery_verified: { icon: "🛡️", bg: "bg-emerald-100 text-emerald-700" },
  item_flagged: { icon: "⚑", bg: "bg-amber-100 text-amber-700" },
  info: { icon: "🔔", bg: "bg-indigo-100 text-indigo-700" },
};

const formatRelativeTime = (isoDate) => {
  if (!isoDate) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(isoDate).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
};

const resolveNotificationLink = (n) => {
  if (n?.link) return n.link;
  if (n?.foundItemId) return `/dashboard/items/${n.foundItemId}`;
  if (n?.itemId) return `/dashboard/items/${n.itemId}`;
  return "/dashboard";
};

/**
 * NotificationBell — navbar bell icon with unread badge, real-time Socket.IO updates,
 * persistent MongoDB history, individual/bulk read actions, and click-to-navigate.
 */
const NotificationBell = () => {
  const { user } = useAuth();
  const { socket } = useSocket();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [markingAll, setMarkingAll] = useState(false);

  const containerRef = useRef(null);

  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError("");
    try {
      const data = await getNotifications(30);
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount ?? 0);
    } catch (err) {
      setError(err.message || "Could not load notifications.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  // Listen for real-time notifications on the existing Socket.IO connection
  useEffect(() => {
    if (!socket) return;

    const handleIncoming = (payload) => {
      if (!payload || !payload.message) return;

      setNotifications((prev) => {
        if (payload._id && prev.some((n) => n._id === payload._id)) {
          return prev;
        }
        const entry = {
          _id: payload._id || `temp-${Date.now()}`,
          type: payload.type || "info",
          title: payload.title || "Notification",
          message: payload.message,
          link: payload.link,
          itemId: payload.itemId || null,
          foundItemId: payload.foundItemId || null,
          read: Boolean(payload.read),
          createdAt: payload.createdAt || new Date().toISOString(),
        };
        return [entry, ...prev].slice(0, 50);
      });

      if (!payload.read) {
        setUnreadCount((c) => c + 1);
      }
    };

    socket.on("notification", handleIncoming);
    return () => socket.off("notification", handleIncoming);
  }, [socket]);

  useEffect(() => {
    const onExternalRead = (e) => {
      const readId = e.detail;
      if (!readId) return;
      setNotifications((prev) => {
        const target = prev.find((n) => n._id === readId);
        if (target && !target.read) {
          setUnreadCount((c) => Math.max(0, c - 1));
        }
        return prev.map((n) => (n._id === readId ? { ...n, read: true } : n));
      });
    };
    window.addEventListener("vt:notification-read", onExternalRead);
    return () => window.removeEventListener("vt:notification-read", onExternalRead);
  }, []);

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEscape = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  const handleMarkRead = async (id) => {
    if (!id || String(id).startsWith("temp-")) return;
    setNotifications((prev) =>
      prev.map((n) => (n._id === id ? { ...n, read: true } : n))
    );
    setUnreadCount((c) => Math.max(0, c - 1));
    try {
      const res = await markNotificationAsRead(id);
      if (typeof res.unreadCount === "number") {
        setUnreadCount(res.unreadCount);
      }
    } catch {
      fetchNotifications();
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await markAllNotificationsAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch (err) {
      setError(err.message || "Failed to mark all as read.");
    } finally {
      setMarkingAll(false);
    }
  };

  const handleItemClick = async (n) => {
    if (!n.read && n._id) {
      await handleMarkRead(n._id);
    }
    setOpen(false);
    navigate(resolveNotificationLink(n));
  };

  const badgeText = unreadCount > 99 ? "99+" : String(unreadCount);

  return (
    <div ref={containerRef} className="relative">
      <button
        id="notification-bell-btn"
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
        aria-expanded={open}
        className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors"
      >
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>

        {unreadCount > 0 && (
          <span
            id="notification-unread-badge"
            className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center leading-none ring-2 ring-white"
          >
            {badgeText}
          </span>
        )}
      </button>

      {open && (
        <div
          id="notification-dropdown"
          className="fixed right-3 left-3 top-14 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">Notifications</h3>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-100 text-indigo-700">
                  {unreadCount} new
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={handleMarkAllRead}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 disabled:opacity-50"
              >
                {markingAll ? "Marking…" : "Mark all as read"}
              </button>
            )}
          </div>

          {/* Body */}
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {loading && notifications.length === 0 ? (
              <div className="py-10 flex justify-center">
                <Spinner size="sm" label="Loading notifications…" />
              </div>
            ) : error ? (
              <div className="px-4 py-8 text-center">
                <p className="text-xs text-red-600">{error}</p>
                <button
                  type="button"
                  onClick={fetchNotifications}
                  className="mt-2 text-xs font-semibold text-indigo-600 hover:underline"
                >
                  Retry
                </button>
              </div>
            ) : notifications.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <p className="text-2xl mb-1.5">🔔</p>
                <p className="text-sm font-medium text-slate-700">You&apos;re all caught up</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  AI match updates, status changes, and verifications will appear here.
                </p>
              </div>
            ) : (
              notifications.map((n) => {
                const style = TYPE_STYLES[n.type] || TYPE_STYLES.info;
                return (
                  <div
                    key={n._id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleItemClick(n)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleItemClick(n);
                      }
                    }}
                    className={`px-4 py-3 flex items-start gap-3 cursor-pointer transition-colors hover:bg-slate-50 ${
                      n.read ? "bg-white" : "bg-indigo-50/40"
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm shrink-0 mt-0.5 ${style.bg}`}
                    >
                      {style.icon}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {n.title || "Notification"}
                        </p>
                        <span className="text-[11px] text-slate-400 shrink-0">
                          {formatRelativeTime(n.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5 line-clamp-2 leading-relaxed">
                        {n.message}
                      </p>
                      {!n.read && (
                        <div className="mt-1.5 flex items-center justify-between">
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600">
                            <span className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
                            Unread
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMarkRead(n._id);
                            }}
                            className="text-[11px] font-semibold text-slate-500 hover:text-indigo-600"
                          >
                            Mark read
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationBell;
