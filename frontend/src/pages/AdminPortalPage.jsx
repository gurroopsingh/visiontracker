import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import {
  getAdminStats,
  getAdminItems,
  getAdminUsers,
  createAdminUser,
  updateAdminUser,
  updateUserRole,
  deleteAdminUser,
  dismissAdminItemFlags,
  getAdminMatches,
} from "../services/adminService.js";
import { updateItem, deleteItem, acceptMatch, rejectMatch } from "../services/itemService.js";
import Spinner from "../components/Spinner.jsx";
import Toast from "../components/Toast.jsx";

const TABS = [
  { id: "items", label: "All Items" },
  { id: "lost", label: "Lost Items" },
  { id: "found", label: "Found Items" },
  { id: "flagged", label: "Flagged" },
  { id: "users", label: "Users" },
  { id: "matches", label: "AI Matches" },
];

const EMPTY_USER_FORM = {
  name: "",
  email: "",
  password: "",
  role: "student",
  isVerified: true,
};

const AdminPortalPage = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState("items");

  const [stats, setStats] = useState(null);
  const [items, setItems] = useState([]);
  const [users, setUsers] = useState([]);
  const [matches, setMatches] = useState([]);

  const [itemTypeFilter, setItemTypeFilter] = useState("all");
  const [itemStatusFilter, setItemStatusFilter] = useState("all");
  const [itemSearch, setItemSearch] = useState("");
  const [userSearch, setUserSearch] = useState("");

  const [showAddUser, setShowAddUser] = useState(false);
  const [addUserForm, setAddUserForm] = useState(EMPTY_USER_FORM);
  const [editingUserId, setEditingUserId] = useState(null);
  const [editUserForm, setEditUserForm] = useState(EMPTY_USER_FORM);

  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [statsRes, itemsRes, usersRes, matchesRes] = await Promise.all([
        getAdminStats(),
        getAdminItems({ limit: 100 }),
        getAdminUsers(),
        getAdminMatches(),
      ]);
      setStats(statsRes.stats);
      setItems(itemsRes.items || []);
      setUsers(usersRes.users || []);
      setMatches(matchesRes.matches || []);
    } catch (err) {
      setToast({ message: err.message, type: "error" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const refreshStats = async () => {
    try {
      const statsRes = await getAdminStats();
      setStats(statsRes.stats);
    } catch {
      // ignore non-fatal stats refresh error
    }
  };

  const handleStatusChange = async (itemId, newStatus) => {
    setBusyId(itemId);
    try {
      const res = await updateItem(itemId, { status: newStatus });
      setItems((prev) =>
        prev.map((i) => (i._id === itemId ? { ...i, status: res.item.status } : i))
      );
      setToast({ message: `Item status updated to ${newStatus}.`, type: "success" });
      refreshStats();
    } catch (err) {
      setToast({ message: err.message, type: "error" });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteItem = async (itemId) => {
    setBusyId(itemId);
    try {
      await deleteItem(itemId);
      setItems((prev) => prev.filter((i) => i._id !== itemId));
      setMatches((prev) =>
        prev.filter((m) => m.lostItem?._id !== itemId && m.foundItem?._id !== itemId)
      );
      setConfirmDeleteItemId(null);
      setToast({ message: "Item deleted.", type: "success" });
      refreshStats();
    } catch (err) {
      setToast({ message: err.message, type: "error" });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleRole = async (targetUser) => {
    const nextRole = targetUser.role === "admin" ? "student" : "admin";
    setBusyId(targetUser._id);
    try {
      const res = await updateUserRole(targetUser._id, nextRole);
      setUsers((prev) =>
        prev.map((u) => (u._id === targetUser._id ? { ...u, role: res.user.role } : u))
      );
      setToast({
        message: `${targetUser.name} is now ${nextRole}.`,
        type: "success",
      });
      refreshStats();
    } catch (err) {
      setToast({ message: err.message, type: "error" });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteUser = async (targetUserId) => {
    setBusyId(targetUserId);
    try {
      await deleteAdminUser(targetUserId);
      setUsers((prev) => prev.filter((u) => u._id !== targetUserId));
      setItems((prev) => prev.filter((i) => i.reportedBy?._id !== targetUserId));
      setConfirmDeleteUserId(null);
      setToast({ message: "User and their reports deleted.", type: "success" });
      loadAll();
    } catch (err) {
      setToast({ message: err.message, type: "error" });
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setBusyId("create-user");
    try {
      const res = await createAdminUser(addUserForm);
      setUsers((prev) => [res.user, ...prev]);
      setAddUserForm(EMPTY_USER_FORM);
      setShowAddUser(false);
      setToast({ message: `User ${res.user.name} created.`, type: "success" });
      refreshStats();
    } catch (err) {
      setToast({ message: err.message, type: "error" });
    } finally {
      setBusyId(null);
    }
  };

  const startEditUser = (targetUser) => {
    setShowAddUser(false);
    setEditingUserId(targetUser._id);
    setEditUserForm({
      name: targetUser.name || "",
      email: targetUser.email || "",
      password: "",
      role: targetUser.role || "student",
      isVerified: Boolean(targetUser.isVerified),
    });
  };

  const handleUpdateUser = async (e) => {
    e.preventDefault();
    if (!editingUserId) return;
    setBusyId(editingUserId);
    try {
      const payload = {
        name: editUserForm.name,
        email: editUserForm.email,
        role: editUserForm.role,
        isVerified: editUserForm.isVerified,
      };
      if (editUserForm.password.trim()) {
        payload.password = editUserForm.password;
      }
      const res = await updateAdminUser(editingUserId, payload);
      setUsers((prev) => prev.map((u) => (u._id === editingUserId ? res.user : u)));
      setEditingUserId(null);
      setEditUserForm(EMPTY_USER_FORM);
      setToast({ message: `Updated ${res.user.name}.`, type: "success" });
      refreshStats();
    } catch (err) {
      setToast({ message: err.message, type: "error" });
    } finally {
      setBusyId(null);
    }
  };

  const handleDismissFlags = async (itemId) => {
    setBusyId(itemId);
    try {
      const res = await dismissAdminItemFlags(itemId);
      setItems((prev) =>
        prev.map((i) => (i._id === itemId ? { ...i, flags: res.item?.flags || [] } : i))
      );
      setToast({ message: "Listing flags dismissed.", type: "success" });
      refreshStats();
    } catch (err) {
      setToast({ message: err.message, type: "error" });
    } finally {
      setBusyId(null);
    }
  };

  const handleMatchAction = async (matchId, action) => {
    setBusyId(matchId);
    try {
      const res =
        action === "accept" ? await acceptMatch(matchId) : await rejectMatch(matchId);
      const nextStatus = res.match?.status || (action === "accept" ? "accepted" : "rejected");
      setMatches((prev) =>
        prev.map((m) => (m._id === matchId ? { ...m, status: nextStatus } : m))
      );
      setToast({ message: `Match ${nextStatus}.`, type: "success" });
      refreshStats();
    } catch (err) {
      setToast({ message: err.message, type: "error" });
    } finally {
      setBusyId(null);
    }
  };

  const lostItemsCount = items.filter((i) => i.type === "lost").length;
  const foundItemsCount = items.filter((i) => i.type === "found").length;
  const flaggedItems = items.filter((i) => Array.isArray(i.flags) && i.flags.length > 0);
  const isItemTab = activeTab === "items" || activeTab === "lost" || activeTab === "found";
  const effectiveType =
    activeTab === "lost" ? "lost" : activeTab === "found" ? "found" : itemTypeFilter;

  const filteredUsers = users.filter((u) => {
    if (!userSearch.trim()) return true;
    const q = userSearch.trim().toLowerCase();
    return [u.name, u.email, u.role]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(q);
  });

  const filteredItems = items.filter((item) => {
    if (effectiveType !== "all" && item.type !== effectiveType) return false;
    if (itemStatusFilter !== "all" && item.status !== itemStatusFilter) return false;
    if (itemSearch.trim()) {
      const q = itemSearch.trim().toLowerCase();
      const hay = [
        item.title,
        item.description,
        item.location,
        item.category,
        item.mobileNo,
        item.reportedBy?.name,
        item.reportedBy?.email,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner size="lg" label="Loading Admin Portal…" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <span className="inline-block px-2.5 py-0.5 bg-indigo-50 text-indigo-700 text-xs font-semibold rounded-full mb-1.5">
            Admin Portal
          </span>
          <h1 className="text-xl font-bold text-slate-900">Campus Moderation & Overview</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Manage all lost and found reports, registered users, and AI matches.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAll}
          className="self-start sm:self-auto px-4 py-2 text-xs font-semibold border border-slate-200 bg-white rounded-lg text-slate-700 hover:bg-slate-50 transition-colors"
        >
          Refresh Data
        </button>
      </div>

      {toast && (
        <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />
      )}

      {/* Stats Overview */}
      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Total Users"
            value={stats.users.total}
            hint={`${stats.users.students} students · ${stats.users.admins} admins`}
            color="text-indigo-600"
            bg="bg-indigo-50"
            icon="👥"
          />
          <StatCard
            label="Total Reports"
            value={stats.items.total}
            hint={`${stats.items.lost} lost · ${stats.items.found} found`}
            color="text-slate-900"
            bg="bg-slate-100"
            icon="📦"
          />
          <StatCard
            label="Active Items"
            value={stats.items.active}
            hint={`${stats.items.verifiedRecovered ?? 0} verified · ${stats.items.flagged ?? 0} flagged`}
            color="text-emerald-600"
            bg="bg-emerald-50"
            icon="📌"
          />
          <StatCard
            label="AI Matches"
            value={stats.matches.total}
            hint={`${stats.matches.pending} pending · ${stats.matches.accepted} accepted`}
            color="text-violet-600"
            bg="bg-violet-50"
            icon="🤖"
          />
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200">
        {TABS.map((tab) => {
          const count =
            tab.id === "items"
              ? items.length
              : tab.id === "lost"
              ? lostItemsCount
              : tab.id === "found"
              ? foundItemsCount
              : tab.id === "flagged"
              ? flaggedItems.length
              : tab.id === "users"
              ? users.length
              : matches.length;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                active
                  ? "border-indigo-600 text-indigo-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {tab.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Tab: All / Lost / Found Items */}
      {isItemTab && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={itemSearch}
              onChange={(e) => setItemSearch(e.target.value)}
              placeholder="Search title, location, mobile, reporter…"
              className="flex-1 px-3.5 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {activeTab === "items" && (
              <select
                value={itemTypeFilter}
                onChange={(e) => setItemTypeFilter(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="all">All Types</option>
                <option value="lost">Lost</option>
                <option value="found">Found</option>
              </select>
            )}
            <select
              value={itemStatusFilter}
              onChange={(e) => setItemStatusFilter(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
          </div>

          {filteredItems.length === 0 ? (
            <EmptyBox
              message={
                items.length === 0
                  ? "No lost or found items have been reported yet."
                  : `No matching ${effectiveType === "all" ? "" : effectiveType + " "}items found.`
              }
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              {filteredItems.map((item) => (
                <div
                  key={item._id}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {(() => {
                      const imgs =
                        Array.isArray(item.imageUrls) && item.imageUrls.length > 0
                          ? item.imageUrls
                          : item.imageUrl
                          ? [item.imageUrl]
                          : [];
                      if (imgs.length === 0) return null;
                      return (
                        <div className="relative shrink-0">
                          <img
                            src={imgs[0]}
                            alt={item.title}
                            className="w-14 h-14 rounded-lg object-cover border border-slate-200"
                            onError={(e) => {
                              e.target.style.display = "none";
                            }}
                          />
                          {imgs.length > 1 && (
                            <span className="absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-semibold">
                              {imgs.length}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${
                            item.type === "lost"
                              ? "bg-red-100 text-red-700"
                              : "bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          {item.type}
                        </span>
                        <span className="text-xs text-slate-400">{item.category}</span>
                        <span className="text-xs text-slate-400">• {item.location}</span>
                        {item.date && (
                          <span className="text-xs text-slate-400">
                            • {new Date(item.date).toLocaleDateString("en-IN")}
                          </span>
                        )}
                        {item.verifiedRecovered && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700">
                            ✓ Verified
                          </span>
                        )}
                        {item.flags?.length > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700">
                            ⚑ {item.flags.length} flag{item.flags.length === 1 ? "" : "s"}
                          </span>
                        )}
                      </div>
                      <Link
                        to={`/dashboard/items/${item._id}`}
                        className="block text-sm font-semibold text-slate-900 hover:text-indigo-600 truncate"
                      >
                        {item.title}
                      </Link>
                      {item.description && (
                        <p className="text-xs text-slate-500 line-clamp-1">{item.description}</p>
                      )}
                      <p className="text-xs text-slate-500">
                        Reporter: <span className="font-medium">{item.reportedBy?.name || "Unknown"}</span> (
                        {item.reportedBy?.email || "—"})
                        {item.mobileNo && (
                          <>
                            {" "}
                            • Mobile:{" "}
                            <a
                              href={`tel:${item.mobileNo.replace(/\s+/g, "")}`}
                              className="text-indigo-600 hover:underline font-medium"
                            >
                              {item.mobileNo}
                            </a>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label={`Status for ${item.title}`}
                      value={item.status}
                      disabled={busyId === item._id}
                      onChange={(e) => handleStatusChange(item._id, e.target.value)}
                      className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="active">Active</option>
                      <option value="resolved">Resolved</option>
                      <option value="closed">Closed</option>
                    </select>

                    <Link
                      to={`/dashboard/items/${item._id}`}
                      className="px-3 py-1.5 text-xs font-semibold bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors"
                    >
                      View
                    </Link>

                    {confirmDeleteItemId === item._id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === item._id}
                          onClick={() => handleDeleteItem(item._id)}
                          className="px-2.5 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg hover:bg-red-700"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteItemId(null)}
                          className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteItemId(item._id)}
                        className="px-3 py-1.5 text-xs font-semibold bg-red-50 text-red-700 rounded-lg hover:bg-red-100 transition-colors"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab: Flagged Items */}
      {activeTab === "flagged" && (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {flaggedItems.length === 0 ? (
            <EmptyBox message="No flagged fake or duplicate listings." />
          ) : (
            flaggedItems.map((item) => (
              <div
                key={item._id}
                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${
                        item.type === "lost"
                          ? "bg-red-100 text-red-700"
                          : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      {item.type}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700">
                      ⚑ {item.flags.length} flag{item.flags.length === 1 ? "" : "s"}
                    </span>
                    <span className="text-xs text-slate-400">{item.category} • {item.location}</span>
                  </div>
                  <Link
                    to={`/dashboard/items/${item._id}`}
                    className="block text-sm font-semibold text-slate-900 hover:text-indigo-600 truncate"
                  >
                    {item.title}
                  </Link>
                  <div className="space-y-1">
                    {item.flags.map((f, idx) => (
                      <p key={f._id || idx} className="text-xs text-amber-800">
                        <strong className="capitalize">{f.reason}</strong>
                        {f.reportedBy?.name ? ` • by ${f.reportedBy.name}` : ""}
                        {f.details ? ` — "${f.details}"` : ""}
                      </p>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Link
                    to={`/dashboard/items/${item._id}`}
                    className="px-3 py-1.5 text-xs font-semibold bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors"
                  >
                    Inspect
                  </Link>
                  <button
                    type="button"
                    disabled={busyId === item._id}
                    onClick={() => handleDismissFlags(item._id)}
                    className="px-3 py-1.5 text-xs font-semibold border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors"
                  >
                    Dismiss Flags
                  </button>
                  <button
                    type="button"
                    disabled={busyId === item._id}
                    onClick={() => handleDeleteItem(item._id)}
                    className="px-3 py-1.5 text-xs font-semibold bg-red-50 text-red-700 rounded-lg hover:bg-red-100 disabled:opacity-60 transition-colors"
                  >
                    Delete Listing
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab: Users */}
      {activeTab === "users" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search users by name, email, or role…"
              className="flex-1 px-3.5 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="button"
              onClick={() => {
                setEditingUserId(null);
                setAddUserForm(EMPTY_USER_FORM);
                setShowAddUser((v) => !v);
              }}
              className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors shrink-0"
            >
              {showAddUser ? "Close Form" : "+ Add User"}
            </button>
          </div>

          {showAddUser && (
            <UserFormCard
              title="Add New User"
              submitLabel="Create User"
              busy={busyId === "create-user"}
              form={addUserForm}
              onChange={setAddUserForm}
              onSubmit={handleCreateUser}
              onCancel={() => setShowAddUser(false)}
              passwordRequired
            />
          )}

          {editingUserId && (
            <UserFormCard
              title="Update User Details"
              submitLabel="Save Changes"
              busy={busyId === editingUserId}
              form={editUserForm}
              onChange={setEditUserForm}
              onSubmit={handleUpdateUser}
              onCancel={() => setEditingUserId(null)}
              isSelf={editingUserId === user?.id}
            />
          )}

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {filteredUsers.length === 0 ? (
              <EmptyBox message="No users found." />
            ) : (
              filteredUsers.map((u) => {
                const isSelf = u._id === user?.id;
                return (
                  <div
                    key={u._id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900 truncate">{u.name}</p>
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${
                            u.role === "admin"
                              ? "bg-indigo-100 text-indigo-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {u.role}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                            u.isVerified
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {u.isVerified ? "Verified" : "Unverified"}
                        </span>
                        {isSelf && (
                          <span className="text-xs text-slate-400 font-medium">(You)</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        {u.email} • {u.reportCount} report{u.reportCount === 1 ? "" : "s"} • Joined{" "}
                        {new Date(u.createdAt).toLocaleDateString("en-IN")}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === u._id}
                        onClick={() => startEditUser(u)}
                        className="px-3 py-1.5 text-xs font-semibold bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors"
                      >
                        Edit
                      </button>

                      <button
                        type="button"
                        disabled={isSelf || busyId === u._id}
                        onClick={() => handleToggleRole(u)}
                        className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        {u.role === "admin" ? "Demote to Student" : "Make Admin"}
                      </button>

                      {!isSelf &&
                        (confirmDeleteUserId === u._id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === u._id}
                              onClick={() => handleDeleteUser(u._id)}
                              className="px-2.5 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg hover:bg-red-700"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteUserId(null)}
                              className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteUserId(u._id)}
                            className="px-3 py-1.5 text-xs font-semibold bg-red-50 text-red-700 rounded-lg hover:bg-red-100 transition-colors"
                          >
                            Remove
                          </button>
                        ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Tab: AI Matches */}
      {activeTab === "matches" && (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {matches.length === 0 ? (
            <EmptyBox message="No AI matches recorded yet." />
          ) : (
            matches.map((m) => (
              <div
                key={m._id}
                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-violet-50 text-violet-700">
                      {Math.round(m.similarityScore * 100)}% match
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium capitalize bg-slate-100 text-slate-700">
                      {m.status}
                    </span>
                  </div>
                  <p className="text-sm text-slate-800">
                    <strong>Lost:</strong> {m.lostItem?.title} ({m.lostItem?.reportedBy?.name || "—"}
                    {m.lostItem?.mobileNo ? `, ${m.lostItem.mobileNo}` : ""})
                  </p>
                  <p className="text-sm text-slate-800">
                    <strong>Found:</strong> {m.foundItem?.title} ({m.foundItem?.reportedBy?.name || "—"}
                    {m.foundItem?.mobileNo ? `, ${m.foundItem.mobileNo}` : ""})
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {m.lostItem?._id && (
                    <Link
                      to={`/dashboard/items/${m.lostItem._id}`}
                      className="px-3 py-1.5 text-xs font-semibold bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200"
                    >
                      Lost Item
                    </Link>
                  )}
                  {m.foundItem?._id && (
                    <Link
                      to={`/dashboard/items/${m.foundItem._id}`}
                      className="px-3 py-1.5 text-xs font-semibold bg-indigo-50 text-indigo-700 rounded-lg hover:bg-indigo-100"
                    >
                      Found Item
                    </Link>
                  )}
                  {m.status === "pending" && (
                    <>
                      <button
                        type="button"
                        disabled={busyId === m._id}
                        onClick={() => handleMatchAction(m._id, "accept")}
                        className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-60"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={busyId === m._id}
                        onClick={() => handleMatchAction(m._id, "reject")}
                        className="px-3 py-1.5 text-xs font-semibold border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 disabled:opacity-60"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

const StatCard = ({ label, value, hint, color, bg, icon }) => (
  <div className="bg-white border border-slate-200 rounded-xl p-5">
    <div className={`w-10 h-10 rounded-xl ${bg} flex items-center justify-center text-xl mb-3`}>
      {icon}
    </div>
    <p className={`text-2xl font-bold ${color}`}>{value}</p>
    <p className="text-xs text-slate-700 mt-1 font-semibold">{label}</p>
    <p className="text-xs text-slate-400 mt-0.5">{hint}</p>
  </div>
);

const EmptyBox = ({ message }) => (
  <div className="bg-white border border-slate-200 rounded-xl py-12 text-center text-sm text-slate-500">
    {message}
  </div>
);

const UserFormCard = ({
  title,
  submitLabel,
  busy,
  form,
  onChange,
  onSubmit,
  onCancel,
  passwordRequired = false,
  isSelf = false,
}) => (
  <form
    onSubmit={onSubmit}
    className="bg-white border border-indigo-200 rounded-xl p-5 space-y-4 shadow-sm"
  >
    <div className="flex items-center justify-between">
      <h3 className="text-sm font-bold text-slate-900">{title}</h3>
      <button
        type="button"
        onClick={onCancel}
        className="text-xs text-slate-500 hover:text-slate-800"
      >
        Cancel
      </button>
    </div>

    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
        <input
          type="text"
          required
          minLength={2}
          value={form.name}
          onChange={(e) => onChange({ ...form, name: e.target.value })}
          placeholder="Full name"
          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
        <input
          type="email"
          required
          value={form.email}
          onChange={(e) => onChange({ ...form, email: e.target.value })}
          placeholder="student@chitkara.edu.in"
          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">
          {passwordRequired ? "Password" : "New Password (optional)"}
        </label>
        <input
          type="password"
          required={passwordRequired}
          minLength={6}
          value={form.password}
          onChange={(e) => onChange({ ...form, password: e.target.value })}
          placeholder={passwordRequired ? "Min. 6 characters" : "Leave blank to keep"}
          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">Role</label>
        <select
          value={form.role}
          disabled={isSelf}
          onChange={(e) => onChange({ ...form, role: e.target.value })}
          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
        >
          <option value="student">Student</option>
          <option value="admin">Admin</option>
        </select>
      </div>
    </div>

    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
        <input
          type="checkbox"
          checked={Boolean(form.isVerified)}
          onChange={(e) => onChange({ ...form, isVerified: e.target.checked })}
          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
        />
        Email verified (ready to sign in)
      </label>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-3.5 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy}
          className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors"
        >
          {busy ? "Saving…" : submitLabel}
        </button>
      </div>
    </div>
  </form>
);

export default AdminPortalPage;
