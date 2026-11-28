import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useSocket } from "../context/SocketContext.jsx";
import { getItems, getMatches, acceptMatch, rejectMatch } from "../services/itemService.js";
import Spinner from "../components/Spinner.jsx";
import Toast from "../components/Toast.jsx";

/**
 * DashboardPage — user-scoped overview with own stats, AI matches, and recent items.
 */
const DashboardPage = () => {
  const { user } = useAuth();
  const { socket } = useSocket();

  // State for fetched data
  const [lostCount, setLostCount] = useState(0);
  const [foundCount, setFoundCount] = useState(0);
  const [matches, setMatches] = useState([]);
  const [recentItems, setRecentItems] = useState([]);

  // UI state
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingMatchId, setUpdatingMatchId] = useState(null);

  const loadMatches = useCallback(async () => {
    try {
      const matchData = await getMatches();
      setMatches(matchData.matches || []);
    } catch {
      // ignore if user has no matches or request skipped
    }
  }, []);

  // useEffect: load user-scoped dashboard data on mount
  useEffect(() => {
    const fetchStats = async () => {
      try {
        const [lostData, foundData] = await Promise.all([
          getItems({ type: "lost" }),
          getItems({ type: "found" }),
        ]);
        setLostCount(lostData.total ?? lostData.count);
        setFoundCount(foundData.total ?? foundData.count);
        // Combine and take the 6 most recent
        const combined = [...lostData.items, ...foundData.items]
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
          .slice(0, 6);
        setRecentItems(combined);
        await loadMatches();
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchStats();
  }, [loadMatches]);

  // Refresh AI matches live when a match notification arrives
  useEffect(() => {
    if (!socket) return;
    const onNotification = (data) => {
      if (data?.type === "match") {
        loadMatches();
      }
    };
    socket.on("notification", onNotification);
    return () => socket.off("notification", onNotification);
  }, [socket, loadMatches]);

  const handleMatchAction = async (matchId, action) => {
    setUpdatingMatchId(matchId);
    setError("");
    try {
      const res =
        action === "accept"
          ? await acceptMatch(matchId)
          : await rejectMatch(matchId);
      const nextStatus = res.match?.status || (action === "accept" ? "accepted" : "rejected");
      setMatches((prev) =>
        prev.map((m) => (m._id === matchId ? { ...m, status: nextStatus } : m))
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setUpdatingMatchId(null);
    }
  };

  const activeMatchCount = matches.filter((m) => m.status !== "rejected").length;

  const typeStyles = {
    lost: "bg-red-100 text-red-700",
    found: "bg-emerald-100 text-emerald-700",
  };

  const matchStatusStyles = {
    pending: "bg-amber-50 text-amber-700",
    accepted: "bg-emerald-50 text-emerald-700",
    rejected: "bg-slate-100 text-slate-500",
  };

  return (
    <div className="space-y-6">
      {/* Welcome */}
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          Welcome back, {user?.name?.split(" ")[0]} 👋
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Your reported items and AI match updates.
        </p>
      </div>

      {error && <Toast message={error} type="error" onClose={() => setError("")} />}

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label={user?.role === "admin" ? "All Lost Reports" : "My Lost Reports"}
          value={loading ? "—" : lostCount}
          color="text-red-600"
          bg="bg-red-50"
          icon="📋"
        />
        <StatCard
          label={user?.role === "admin" ? "All Found Reports" : "My Found Reports"}
          value={loading ? "—" : foundCount}
          color="text-emerald-600"
          bg="bg-emerald-50"
          icon="🔍"
        />
        <StatCard
          label={user?.role === "admin" ? "Total Campus Items" : "My Total Items"}
          value={loading ? "—" : lostCount + foundCount}
          color="text-indigo-600"
          bg="bg-indigo-50"
          icon="📦"
        />
        <StatCard
          label="AI Matches"
          value={loading ? "—" : activeMatchCount}
          color="text-violet-600"
          bg="bg-violet-50"
          icon="🤖"
        />
      </div>

      {/* Quick Actions */}
      <div className="grid sm:grid-cols-2 gap-4">
        <Link
          to="/dashboard/report-lost"
          className="flex items-center gap-4 p-5 bg-white border border-slate-200 rounded-xl hover:shadow-md hover:border-red-200 transition-all group"
        >
          <div className="w-12 h-12 rounded-xl bg-red-50 flex items-center justify-center text-2xl shrink-0 group-hover:scale-105 transition-transform">
            📋
          </div>
          <div>
            <p className="font-semibold text-slate-900">Report Lost Item</p>
            <p className="text-xs text-slate-500 mt-0.5">
              Describe what you lost and when.
            </p>
          </div>
        </Link>

        <Link
          to="/dashboard/report-found"
          className="flex items-center gap-4 p-5 bg-white border border-slate-200 rounded-xl hover:shadow-md hover:border-emerald-200 transition-all group"
        >
          <div className="w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center text-2xl shrink-0 group-hover:scale-105 transition-transform">
            🔍
          </div>
          <div>
            <p className="font-semibold text-slate-900">Report Found Item</p>
            <p className="text-xs text-slate-500 mt-0.5">
              Help someone recover their item.
            </p>
          </div>
        </Link>
      </div>

      {/* AI Matches */}
      {!loading && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-slate-900">AI Matches for Your Lost Items</h2>
            <span className="text-xs text-slate-400">{activeMatchCount} active</span>
          </div>

          {matches.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl py-8 px-5 text-center">
              <p className="text-sm font-medium text-slate-600">No AI matches yet</p>
              <p className="text-xs text-slate-400 mt-1">
                Upload a photo when reporting a lost item — matching found items will appear here automatically.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
              {matches.map((m) => (
                <div
                  key={m._id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-5 py-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-violet-50 text-violet-700">
                        {Math.round(m.similarityScore * 100)}% match
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium capitalize ${
                          matchStatusStyles[m.status] || matchStatusStyles.pending
                        }`}
                      >
                        {m.status}
                      </span>
                      <span className="text-xs text-slate-400">
                        For your lost item: <strong className="text-slate-600">{m.lostItem?.title}</strong>
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      Found: {m.foundItem?.title}
                    </p>
                    <p className="text-xs text-slate-500">
                      {m.foundItem?.location}
                      {m.foundItem?.mobileNo ? ` • Contact: ${m.foundItem.mobileNo}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {m.status !== "rejected" && m.foundItem?._id && (
                      <Link
                        to={`/dashboard/items/${m.foundItem._id}`}
                        className="px-3 py-1.5 text-xs font-semibold bg-indigo-50 text-indigo-700 rounded-lg hover:bg-indigo-100 transition-colors"
                      >
                        View Found Item →
                      </Link>
                    )}
                    {m.status === "pending" && (
                      <>
                        <button
                          type="button"
                          disabled={updatingMatchId === m._id}
                          onClick={() => handleMatchAction(m._id, "accept")}
                          className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-60 transition-colors"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          disabled={updatingMatchId === m._id}
                          onClick={() => handleMatchAction(m._id, "reject")}
                          className="px-3 py-1.5 text-xs font-semibold border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors"
                        >
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Recent Activity */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold text-slate-900">Recent Activity</h2>
          <Link
            to="/dashboard/items/lost"
            className="text-xs text-indigo-600 font-medium hover:underline"
          >
            View all →
          </Link>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : recentItems.length === 0 ? (
          <EmptyState />
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
            {recentItems.map((item) => (
              <Link
                key={item._id}
                to={`/dashboard/items/${item._id}`}
                className="flex items-center gap-4 px-5 py-4 hover:bg-slate-50 transition-colors"
              >
                <div
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 capitalize ${
                    typeStyles[item.type]
                  }`}
                >
                  {item.type}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    {item.title}
                  </p>
                  <p className="text-xs text-slate-400 truncate">
                    {item.location} •{" "}
                    {new Date(item.createdAt).toLocaleDateString("en-IN")}
                  </p>
                </div>
                <span className="text-xs text-slate-400 shrink-0">
                  {item.category}
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const StatCard = ({ label, value, color, bg, icon }) => (
  <div className="bg-white border border-slate-200 rounded-xl p-5">
    <div className={`w-10 h-10 rounded-xl ${bg} flex items-center justify-center text-xl mb-3`}>
      {icon}
    </div>
    <p className={`text-2xl font-bold ${color}`}>{value}</p>
    <p className="text-xs text-slate-500 mt-1 font-medium">{label}</p>
  </div>
);

const EmptyState = () => (
  <div className="bg-white border border-slate-200 rounded-xl py-14 text-center">
    <p className="text-4xl mb-3">📭</p>
    <p className="text-sm font-medium text-slate-600">No items reported yet</p>
    <p className="text-xs text-slate-400 mt-1">
      Be the first — report a lost or found item.
    </p>
  </div>
);

export default DashboardPage;
