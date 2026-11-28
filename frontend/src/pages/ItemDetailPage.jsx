import { useState, useEffect } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import {
  getItemById,
  deleteItem,
  verifyItemRecovery,
  flagItemListing,
} from "../services/itemService.js";
import { useAuth } from "../context/AuthContext.jsx";
import Spinner from "../components/Spinner.jsx";
import Toast from "../components/Toast.jsx";

/**
 * ItemDetailPage — shows full details of a single item.
 * Route: /dashboard/items/:id
 * Demonstrates useParams() for route parameter access.
 */
const ItemDetailPage = () => {
  const { id } = useParams(); // Route parameter
  const { user } = useAuth();
  const navigate = useNavigate();

  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState(null);

  // useEffect: fetch item when id changes
  useEffect(() => {
    const fetch = async () => {
      setLoading(true);
      setError("");
      try {
        const data = await getItemById(id);
        setItem(data.item);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    fetch();
  }, [id]);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [verifyingRecovery, setVerifyingRecovery] = useState(false);
  const [showFlagForm, setShowFlagForm] = useState(false);
  const [flagReason, setFlagReason] = useState("fake");
  const [flagDetails, setFlagDetails] = useState("");
  const [flagSubmitting, setFlagSubmitting] = useState(false);

  const isOwner =
    user &&
    item &&
    (item.reportedBy?._id === user.id ||
      item.reportedBy === user.id ||
      item.reportedBy?._id?.toString() === user.id?.toString());

  const canManage = isOwner || user?.role === "admin";
  const userHasFlagged = Boolean(
    user &&
      item?.flags?.some(
        (f) => (f.reportedBy?._id || f.reportedBy)?.toString() === user.id?.toString()
      )
  );

  const handleVerifyRecovery = async () => {
    setVerifyingRecovery(true);
    try {
      const res = await verifyItemRecovery(id);
      setItem(res.item);
      setToast({ message: res.message || "Item marked as recovered and verified.", type: "success" });
    } catch (err) {
      setToast({ message: err.message, type: "error" });
    } finally {
      setVerifyingRecovery(false);
    }
  };

  const handleFlagSubmit = async (e) => {
    e.preventDefault();
    setFlagSubmitting(true);
    try {
      const res = await flagItemListing(id, { reason: flagReason, details: flagDetails });
      setItem(res.item);
      setShowFlagForm(false);
      setFlagDetails("");
      setToast({ message: res.message || "Listing reported for admin review.", type: "success" });
    } catch (err) {
      setToast({ message: err.message, type: "error" });
    } finally {
      setFlagSubmitting(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteItem(id);
      navigate(
        !isOwner && user?.role === "admin"
          ? "/dashboard/admin"
          : `/dashboard/items/${item.type || "lost"}`
      );
    } catch (err) {
      setToast({ message: err.message, type: "error" });
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner size="lg" label="Loading item details…" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-2xl">
        <Toast message={error} type="error" />
        <button
          onClick={() => navigate(-1)}
          className="mt-4 text-sm text-indigo-600 hover:underline"
        >
          ← Go back
        </button>
      </div>
    );
  }

  if (!item) return null;

  const isLost = item.type === "lost";
  const typeBadge = isLost
    ? "bg-red-100 text-red-700"
    : "bg-emerald-100 text-emerald-700";
  const statusBadge = {
    active: "bg-blue-50 text-blue-700",
    resolved: "bg-gray-100 text-gray-600",
    closed: "bg-gray-100 text-gray-500",
  }[item.status];

  return (
    <div className="max-w-2xl space-y-5">
      {/* Back */}
      <button
        onClick={() => navigate(-1)}
        className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-indigo-600 transition-colors"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
        Back
      </button>

      {toast && (
        <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />
      )}

      {/* Main card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        {/* Badges */}
        <div className="flex flex-wrap items-center gap-2">
          <span className={`px-3 py-1 rounded-full text-xs font-semibold capitalize ${typeBadge}`}>
            {item.type}
          </span>
          <span className={`px-3 py-1 rounded-full text-xs font-medium capitalize ${statusBadge}`}>
            {item.status}
          </span>
          {item.verifiedRecovered && (
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              ✓ Recovery Verified
            </span>
          )}
          {user?.role === "admin" && item.flags?.length > 0 && (
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
              ⚑ {item.flags.length} flag{item.flags.length === 1 ? "" : "s"}
            </span>
          )}
        </div>

        {/* Title */}
        <h1 className="text-xl font-bold text-slate-900">{item.title}</h1>

        {/* Description */}
        <p className="text-sm text-slate-600 leading-relaxed">{item.description}</p>

        {/* Details grid */}
        <div className="grid sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100">
          <Detail label="Category" value={item.category} />
          <Detail label="Location" value={item.location} />
          <Detail
            label="Date"
            value={
              item.date
                ? new Date(item.date).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })
                : "Unknown"
            }
          />
          <Detail label="Brand" value={item.brand || "Not specified"} />
          <Detail label="Color" value={item.color || "Not specified"} />
          <Detail
            label="Reported by"
            value={item.reportedBy?.name || "Anonymous"}
          />
          <Detail
            label="Mobile No"
            value={
              item.mobileNo ? (
                <a
                  href={`tel:${item.mobileNo.replace(/\s+/g, "")}`}
                  className="text-indigo-600 hover:underline"
                >
                  {item.mobileNo}
                </a>
              ) : (
                "Not provided"
              )
            }
          />
        </div>

        {item.additionalDetails && (
          <div className="pt-4 border-t border-slate-100">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
              Additional Details
            </p>
            <p className="text-sm text-slate-600 leading-relaxed">
              {item.additionalDetails}
            </p>
          </div>
        )}

        <div className="pt-4 border-t border-slate-100">
          {(() => {
            const apiBase = import.meta.env.VITE_API_URL || "";
            const images =
              Array.isArray(item.imageUrls) && item.imageUrls.length > 0
                ? item.imageUrls
                : item.imageUrl
                ? [item.imageUrl]
                : [];
            return (
              <>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
                  {images.length > 1 ? `Photos (${images.length} Angles)` : "Image"}
                </p>
                {images.length > 0 ? (
                  <div
                    className={
                      images.length === 1
                        ? "grid grid-cols-1 gap-3"
                        : "grid grid-cols-1 sm:grid-cols-2 gap-3"
                    }
                  >
                    {images.map((url, idx) => (
                      <div
                        key={`${url}-${idx}`}
                        className="relative rounded-xl overflow-hidden border border-slate-100 bg-slate-50"
                      >
                        <img
                          src={`${apiBase}${url}`}
                          alt={`${item.title} - angle ${idx + 1}`}
                          className="w-full max-h-64 object-cover"
                          onError={(e) => {
                            e.target.style.display = "none";
                          }}
                        />
                        {images.length > 1 && (
                          <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-slate-900/75 text-white text-xs font-medium">
                            Angle {idx + 1}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="w-full h-32 bg-slate-100 rounded-xl flex items-center justify-center text-slate-400 text-sm">
                    No image uploaded
                  </div>
                )}
              </>
            );
          })()}
        </div>

        {/* Recovery Verification & Community Reporting */}
        <div className="pt-4 border-t border-slate-100 space-y-3">
          {item.verifiedRecovered ? (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-800">
              <span className="font-semibold">Recovery verified</span>
              {item.verifiedRecoveredBy?.name ? ` by ${item.verifiedRecoveredBy.name}` : ""}
              {item.verifiedRecoveredAt
                ? ` on ${new Date(item.verifiedRecoveredAt).toLocaleDateString("en-IN")}`
                : ""}
              .
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            {!item.verifiedRecovered && (
              <button
                type="button"
                onClick={handleVerifyRecovery}
                disabled={verifyingRecovery}
                className="px-4 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-60 transition-colors"
              >
                {verifyingRecovery ? "Verifying…" : "✓ Verify Item Recovered"}
              </button>
            )}

            {!isOwner &&
              (userHasFlagged ? (
                <span className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
                  ⚑ You reported this listing for review
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowFlagForm((v) => !v)}
                  className="px-3.5 py-2 text-xs font-semibold border border-amber-200 bg-amber-50 text-amber-800 rounded-lg hover:bg-amber-100 transition-colors"
                >
                  {showFlagForm ? "Cancel Report" : "⚑ Report Fake / Duplicate"}
                </button>
              ))}
          </div>

          {showFlagForm && !isOwner && !userHasFlagged && (
            <form
              onSubmit={handleFlagSubmit}
              className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 space-y-3"
            >
              <p className="text-xs font-semibold text-slate-800">
                Report this listing to campus admins
              </p>
              <div className="grid sm:grid-cols-2 gap-3">
                <select
                  value={flagReason}
                  onChange={(e) => setFlagReason(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="fake">Fake / Misleading Listing</option>
                  <option value="duplicate">Duplicate Listing</option>
                  <option value="spam">Spam / Irrelevant</option>
                  <option value="other">Other Concern</option>
                </select>
                <input
                  type="text"
                  value={flagDetails}
                  onChange={(e) => setFlagDetails(e.target.value)}
                  maxLength={300}
                  placeholder="Optional details for admin review…"
                  className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <button
                type="submit"
                disabled={flagSubmitting}
                className="px-4 py-1.5 text-xs font-semibold bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-60 transition-colors"
              >
                {flagSubmitting ? "Submitting…" : "Submit Report"}
              </button>
            </form>
          )}

          {user?.role === "admin" && item.flags?.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 space-y-2">
              <p className="text-xs font-semibold text-amber-900">
                Submitted Flags ({item.flags.length})
              </p>
              {item.flags.map((f, idx) => (
                <p key={f._id || idx} className="text-xs text-amber-800">
                  <span className="font-semibold capitalize">{f.reason}</span>
                  {f.reportedBy?.name ? ` • by ${f.reportedBy.name}` : ""}
                  {f.details ? ` — "${f.details}"` : ""}
                </p>
              ))}
            </div>
          )}
        </div>

        {/* Owner or admin actions */}
        {canManage && (
          <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
            <Link
              to={`/dashboard/items/${id}/edit`}
              className="px-4 py-2 text-sm font-medium border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Edit Report
            </Link>

            {confirmDelete ? (
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-red-600">Are you sure?</span>
                <button
                  id="confirm-delete-btn"
                  onClick={handleDelete}
                  disabled={deleting}
                  className="px-3 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-60 transition-colors"
                >
                  {deleting ? "Deleting…" : "Yes, Delete"}
                </button>
                <button
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                id="delete-report-btn"
                onClick={() => setConfirmDelete(true)}
                className="px-4 py-2 text-sm font-medium bg-red-50 text-red-700 rounded-lg hover:bg-red-100 transition-colors"
              >
                Delete Report
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const Detail = ({ label, value }) => (
  <div>
    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-1">
      {label}
    </p>
    <p className="text-sm text-slate-800 font-medium">{value}</p>
  </div>
);

export default ItemDetailPage;
