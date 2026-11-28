import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { reportFoundItem } from "../services/itemService.js";
import Toast from "../components/Toast.jsx";
import Spinner from "../components/Spinner.jsx";
import AnglePhotoPicker from "../components/AnglePhotoPicker.jsx";
import { validateMobileNo } from "../utils/itemValidation.js";

const CATEGORIES = [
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
 * ReportFoundPage — controlled form for reporting a found item.
 * Sends a multipart/form-data payload supporting image upload (Multer).
 * On success the backend runs an async AI match scan against active lost items.
 */
const ReportFoundPage = () => {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [brand, setBrand] = useState("");
  const [color, setColor] = useState("");
  const [location, setLocation] = useState("");
  const [date, setDate] = useState("");
  const [mobileNo, setMobileNo] = useState("");
  const [additionalDetails, setAdditionalDetails] = useState("");
  const [imageFiles, setImageFiles] = useState([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const navigate = useNavigate();

  const validate = () => {
    if (!title.trim()) return "Title is required.";
    if (!description.trim()) return "Description is required.";
    if (!category) return "Please select a category.";
    if (!location.trim()) return "Location is required.";
    if (!date) return "Date is required.";
    return validateMobileNo(mobileNo);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setLoading(true);
    try {
      // Send multipart/form-data payload to support image upload
      const formData = new FormData();
      formData.append("title", title);
      formData.append("description", description);
      formData.append("category", category);
      formData.append("brand", brand);
      formData.append("color", color);
      formData.append("location", location);
      formData.append("date", date);
      formData.append("mobileNo", mobileNo.trim());
      formData.append("additionalDetails", additionalDetails);
      imageFiles.forEach((file) => {
        formData.append("images", file);
      });

      await reportFoundItem(formData);
      setSuccess("Found item reported! Someone will be very grateful.");
      setTimeout(() => navigate("/dashboard/items/found"), 1500);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Report a Found Item</h1>
        <p className="text-sm text-slate-500 mt-1">
          You found something — help it get back to its owner.
        </p>
      </div>

      {error && <Toast message={error} type="error" onClose={() => setError("")} />}
      {success && <Toast message={success} type="success" />}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
      >
        <Field label="Title *" htmlFor="found-title">
          <input
            id="found-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Blue water bottle"
            className={inputClass}
          />
        </Field>

        <Field label="Description *" htmlFor="found-description">
          <textarea
            id="found-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the item — colour, brand, distinguishing features…"
            rows={4}
            className={inputClass}
          />
        </Field>

        <Field label="Category *" htmlFor="found-category">
          <select
            id="found-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={inputClass}
          >
            <option value="">Select a category</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </Field>

        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Brand" htmlFor="found-brand">
            <input
              id="found-brand"
              type="text"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="e.g., Nike, Apple"
              className={inputClass}
            />
          </Field>
          <Field label="Color" htmlFor="found-color">
            <input
              id="found-color"
              type="text"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              placeholder="e.g., Blue, Red"
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Where did you find it? *" htmlFor="found-location">
          <input
            id="found-location"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g., Parking Lot B, Sports Complex"
            className={inputClass}
          />
        </Field>

        <Field label="When did you find it? *" htmlFor="found-date">
          <input
            id="found-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            max={new Date().toISOString().split("T")[0]}
            className={inputClass}
          />
        </Field>

        <Field label="Mobile No *" htmlFor="found-mobile">
          <input
            id="found-mobile"
            type="tel"
            value={mobileNo}
            onChange={(e) => setMobileNo(e.target.value)}
            placeholder="e.g., +91 98765 43210"
            className={inputClass}
          />
        </Field>

        <Field label="Additional Details" htmlFor="found-additional">
          <textarea
            id="found-additional"
            value={additionalDetails}
            onChange={(e) => setAdditionalDetails(e.target.value)}
            placeholder="Where is the item currently? Contact info?"
            rows={2}
            className={inputClass}
          />
        </Field>

        {/* Multi-angle photo upload UI */}
        <Field label="Photos from different angles (optional, up to 4)" htmlFor="found-image">
          <AnglePhotoPicker
            inputId="found-image"
            files={imageFiles}
            onFilesChange={setImageFiles}
            maxFiles={4}
          />
        </Field>

        <button
          id="report-found-submit"
          type="submit"
          disabled={loading}
          className="w-full py-3 bg-emerald-600 text-white font-semibold rounded-lg text-sm hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
        >
          {loading ? <><Spinner size="sm" /> Submitting…</> : "Submit Found Report"}
        </button>
      </form>
    </div>
  );
};

const Field = ({ label, htmlFor, children }) => (
  <div>
    <label htmlFor={htmlFor} className="block text-sm font-medium text-slate-700 mb-1.5">
      {label}
    </label>
    {children}
  </div>
);

const inputClass =
  "w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-shadow bg-white";

export default ReportFoundPage;
