import { useEffect, useState } from "react";

/**
 * AnglePhotoPicker — reusable multi-angle photo uploader (up to maxFiles total).
 * Supports both existing uploaded URLs (on edit) and newly selected File objects.
 */
const AnglePhotoPicker = ({
  inputId,
  files = [],
  onFilesChange,
  existingUrls = [],
  onRemoveExisting,
  maxFiles = 4,
}) => {
  const [previews, setPreviews] = useState([]);
  const [limitNotice, setLimitNotice] = useState("");

  useEffect(() => {
    const next = files.map((file) => ({
      file,
      url: URL.createObjectURL(file),
    }));
    setPreviews(next);

    return () => {
      next.forEach((entry) => URL.revokeObjectURL(entry.url));
    };
  }, [files]);

  const totalCount = existingUrls.length + files.length;
  const remaining = Math.max(0, maxFiles - totalCount);
  const apiBase = import.meta.env.VITE_API_URL || "";

  const handleSelect = (e) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = "";
    if (selected.length === 0) return;

    const available = Math.max(0, maxFiles - existingUrls.length - files.length);
    if (available <= 0) {
      setLimitNotice(`Maximum of ${maxFiles} angle photos reached.`);
      return;
    }

    const nextFiles = [...files];
    let hitLimit = false;

    for (const file of selected) {
      const duplicate = nextFiles.some(
        (f) => f.name === file.name && f.size === file.size && f.lastModified === file.lastModified
      );
      if (duplicate) continue;
      if (nextFiles.length + existingUrls.length >= maxFiles) {
        hitLimit = true;
        break;
      }
      nextFiles.push(file);
    }

    setLimitNotice(hitLimit ? `Only up to ${maxFiles} photos can be uploaded per item.` : "");
    onFilesChange(nextFiles);
  };

  const handleRemoveNew = (idx) => {
    setLimitNotice("");
    onFilesChange(files.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-3">
      {(existingUrls.length > 0 || previews.length > 0) && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {existingUrls.map((url, idx) => (
            <div
              key={`${url}-${idx}`}
              className="relative group rounded-xl overflow-hidden border border-slate-200 bg-slate-50 aspect-square"
            >
              <img
                src={`${apiBase}${url}`}
                alt={`Angle ${idx + 1}`}
                className="w-full h-full object-cover"
              />
              <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-[10px] font-medium">
                Angle {idx + 1}
              </span>
              {onRemoveExisting && (
                <button
                  type="button"
                  onClick={() => onRemoveExisting(url)}
                  aria-label={`Remove angle ${idx + 1}`}
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-slate-900/75 text-white text-xs font-bold hover:bg-red-600 transition-colors flex items-center justify-center"
                >
                  ×
                </button>
              )}
            </div>
          ))}

          {previews.map((entry, idx) => {
            const angleNumber = existingUrls.length + idx + 1;
            return (
              <div
                key={`${entry.file.name}-${entry.file.lastModified}-${idx}`}
                className="relative group rounded-xl overflow-hidden border border-indigo-200 bg-indigo-50/40 aspect-square"
              >
                <img
                  src={entry.url}
                  alt={entry.file.name}
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-indigo-600/85 text-white text-[10px] font-medium">
                  Angle {angleNumber}
                </span>
                <button
                  type="button"
                  onClick={() => handleRemoveNew(idx)}
                  aria-label={`Remove ${entry.file.name}`}
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-slate-900/75 text-white text-xs font-bold hover:bg-red-600 transition-colors flex items-center justify-center"
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>
      )}

      {remaining > 0 ? (
        <div className="border-2 border-dashed border-slate-200 rounded-lg p-5 text-center hover:border-indigo-300 transition-colors">
          <input
            id={inputId}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={handleSelect}
          />
          <label htmlFor={inputId} className="cursor-pointer block">
            <svg
              className="w-8 h-8 text-slate-300 mx-auto mb-2"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
              />
            </svg>
            <p className="text-sm text-slate-600 font-medium">
              {totalCount > 0
                ? `Add more angle photos (${totalCount}/${maxFiles} selected)`
                : `Upload photos from different angles (up to ${maxFiles})`}
            </p>
            <p className="text-xs text-slate-400 mt-0.5">
              Front, side, back, or close-up shots improve AI matching • PNG, JPG, WebP up to 10MB
            </p>
          </label>
        </div>
      ) : (
        <p className="text-xs text-slate-500">
          {maxFiles}/{maxFiles} angle photos selected. Remove one above to replace it.
        </p>
      )}

      {limitNotice && <p className="text-xs text-amber-600 font-medium">{limitNotice}</p>}
    </div>
  );
};

export default AnglePhotoPicker;
