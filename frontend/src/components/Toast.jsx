/**
 * Toast — inline feedback notification.
 * Props:
 *   message     : string
 *   type        : "success" | "error" | "info"  (default "info")
 *   onClose     : optional dismiss handler
 *   onClick     : optional click handler for actionable notifications
 *   actionLabel : optional link-style prompt shown below the message
 */
const styles = {
  success: "bg-emerald-50 border-emerald-400 text-emerald-800",
  error: "bg-red-50 border-red-400 text-red-800",
  info: "bg-indigo-50 border-indigo-400 text-indigo-800",
};

const icons = {
  success: "✓",
  error: "✕",
  info: "ℹ",
};

const Toast = ({ message, type = "info", onClose, onClick, actionLabel }) => {
  if (!message) return null;
  const isClickable = typeof onClick === "function";

  return (
    <div
      role={isClickable ? "button" : "alert"}
      tabIndex={isClickable ? 0 : undefined}
      onClick={isClickable ? onClick : undefined}
      onKeyDown={
        isClickable
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`toast-enter flex items-start gap-3 border rounded-lg px-4 py-3 text-sm font-medium ${styles[type]} ${
        isClickable ? "cursor-pointer hover:brightness-95 transition" : ""
      }`}
    >
      <span className="shrink-0 text-base leading-5">{icons[type]}</span>
      <div className="flex-1">
        <span>{message}</span>
        {actionLabel && (
          <p className="text-xs font-semibold underline mt-1">{actionLabel}</p>
        )}
      </div>
      {onClose && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          aria-label="Dismiss notification"
          className="shrink-0 opacity-60 hover:opacity-100 transition-opacity"
        >
          ✕
        </button>
      )}
    </div>
  );
};

export default Toast;
