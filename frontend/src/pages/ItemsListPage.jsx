import { useState, useEffect } from "react";
import { getItems } from "../services/itemService.js";
import { useAuth } from "../context/AuthContext.jsx";
import ItemCard from "../components/ItemCard.jsx";
import Spinner from "../components/Spinner.jsx";
import Toast from "../components/Toast.jsx";

const CATEGORIES = [
  "All",
  "Electronics",
  "Clothing",
  "Books & Stationery",
  "Accessories",
  "ID & Cards",
  "Bags & Luggage",
  "Keys",
  "Sports Equipment",
  "Other",
];

/**
 * ItemsListPage — reusable for both Lost and Found feeds.
 * Props:
 *   type: "lost" | "found"
 *
 * Demonstrates:
 *   - useState for search, category, loading, error, items
 *   - useEffect to fetch on mount and when filters change
 */
const ItemsListPage = ({ type }) => {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [locationFilter, setLocationFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [sortBy, setSortBy] = useState("-createdAt");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Fetch items whenever filters change (text inputs debounced by 350ms)
  useEffect(() => {
    const fetchItems = async () => {
      setLoading(true);
      setError("");
      try {
        const filters = { type, sort: sortBy };
        if (category !== "All") filters.category = category;
        if (statusFilter !== "all") filters.status = statusFilter;
        if (locationFilter.trim()) filters.location = locationFilter.trim();
        if (startDate) filters.startDate = startDate;
        if (endDate) filters.endDate = endDate;
        if (search.trim()) filters.search = search.trim();
        const data = await getItems(filters);
        setItems(data.items);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    const hasTextFilter = Boolean(search.trim() || locationFilter.trim());
    const timer = setTimeout(fetchItems, hasTextFilter ? 350 : 0);
    return () => clearTimeout(timer);
  }, [type, category, statusFilter, locationFilter, startDate, endDate, sortBy, search]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    category !== "All" ||
    statusFilter !== "all" ||
    Boolean(locationFilter.trim()) ||
    Boolean(startDate) ||
    Boolean(endDate) ||
    sortBy !== "-createdAt";

  const clearFilters = () => {
    setSearch("");
    setCategory("All");
    setStatusFilter("all");
    setLocationFilter("");
    setStartDate("");
    setEndDate("");
    setSortBy("-createdAt");
  };

  const isLost = type === "lost";
  const isAdmin = user?.role === "admin";
  const badgeClass = isLost
    ? "bg-red-50 text-red-700"
    : "bg-emerald-50 text-emerald-700";

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isLost ? "Lost Items" : "Found Items"}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {isAdmin
              ? isLost
                ? "All lost items reported across campus."
                : "All found items reported across campus."
              : isLost
              ? "View and manage items you reported as lost."
              : "View and manage items you reported as found."}
          </p>
        </div>
        <span
          className={`self-start sm:self-auto px-3 py-1 rounded-full text-xs font-semibold ${badgeClass}`}
        >
          {loading ? "…" : items.length} results
        </span>
      </div>

      {/* Advanced Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          {/* Keywords */}
          <div className="relative flex-1">
            <svg
              className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M21 21l-4.35-4.35M17 11A6 6 0 115 11a6 6 0 0112 0z"
              />
            </svg>
            <input
              id={`${type}-search`}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search keywords (title, brand, color, description)…"
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent bg-white"
            />
          </div>

          {/* Location filter */}
          <input
            id={`${type}-location`}
            type="text"
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            placeholder="Filter by location…"
            className="sm:w-52 px-3.5 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
          />

          {/* Category filter */}
          <select
            id={`${type}-category`}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3.5 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat === "All" ? "All Categories" : cat}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            id={`${type}-status`}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>

          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <label htmlFor={`${type}-start-date`}>From:</label>
            <input
              id={`${type}-start-date`}
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <label htmlFor={`${type}-end-date`}>To:</label>
            <input
              id={`${type}-end-date`}
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <select
            id={`${type}-sort`}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="-createdAt">Newest Reported</option>
            <option value="createdAt">Oldest Reported</option>
            <option value="-date">Latest Item Date</option>
            <option value="date">Earliest Item Date</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="ml-auto px-3 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Content */}
      {error && <Toast message={error} type="error" />}

      {loading ? (
        <div className="flex justify-center py-16">
          <Spinner size="lg" label={`Loading ${type} items…`} />
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-16 text-center">
          <p className="text-5xl mb-4">{isLost ? "😔" : "🔍"}</p>
          <p className="font-semibold text-slate-700">No {type} items found</p>
          <p className="text-sm text-slate-400 mt-1">
            {hasActiveFilters
              ? "Try adjusting your filters."
              : `You haven't reported any ${type} items yet.`}
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => (
            <ItemCard key={item._id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
};

export default ItemsListPage;
