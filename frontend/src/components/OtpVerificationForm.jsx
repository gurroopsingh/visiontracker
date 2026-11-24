import { useState, useEffect } from "react";
import { verifyOtp, resendOtp } from "../services/authService.js";
import Toast from "./Toast.jsx";
import Spinner from "./Spinner.jsx";

/**
 * OtpVerificationForm — reusable 6-digit email OTP verification UI
 * shared between RegisterPage and unverified LoginPage flows.
 */
const OtpVerificationForm = ({
  email,
  title = "Verify your email",
  initialMessage = "",
  initialDevOtp = "",
  initialCooldown = 30,
  onVerified,
  onBack,
  backLabel = "← Back",
}) => {
  const [otp, setOtp] = useState("");
  const [devOtp, setDevOtp] = useState(initialDevOtp);
  const [infoMessage, setInfoMessage] = useState(initialMessage);
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(initialCooldown);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleVerify = async (e) => {
    e.preventDefault();
    setError("");
    const cleaned = otp.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      setError("Please enter the 6-digit numeric OTP sent to your email.");
      return;
    }

    setVerifying(true);
    try {
      const data = await verifyOtp({ email, otp: cleaned });
      onVerified(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    setError("");
    setInfoMessage("");
    setResending(true);
    try {
      const data = await resendOtp({ email });
      setInfoMessage(data.message || "A new verification OTP has been sent.");
      if (data.devOtpPreview) setDevOtp(data.devOtpPreview);
      setCooldown(30);
    } catch (err) {
      setError(err.message);
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="text-center">
        <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-2xl mx-auto mb-3">
          ✉️
        </div>
        <h2 className="text-lg font-bold text-slate-900">{title}</h2>
        <p className="text-sm text-slate-500 mt-1">
          Enter the 6-digit code sent to{" "}
          <span className="font-semibold text-slate-800">{email}</span>
        </p>
      </div>

      {error && <Toast message={error} type="error" onClose={() => setError("")} />}
      {infoMessage && (
        <Toast message={infoMessage} type="info" onClose={() => setInfoMessage("")} />
      )}

      {devOtp && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
          <strong>SMTP not configured yet (Dev mode):</strong> Your test OTP is{" "}
          <code className="font-mono font-bold text-sm">{devOtp}</code>. Add Gmail/SMTP credentials in{" "}
          <code>backend/.env</code> to send real emails.
        </div>
      )}

      <form onSubmit={handleVerify} noValidate className="space-y-4">
        <div>
          <label htmlFor="otp-code" className="block text-sm font-medium text-slate-700 mb-1.5">
            6-Digit OTP
          </label>
          <input
            id="otp-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
            placeholder="••••••"
            className="w-full px-3.5 py-3 border border-slate-200 rounded-lg text-center text-xl font-bold tracking-[0.5em] text-slate-900 placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
          />
        </div>

        <button
          id="verify-otp-submit"
          type="submit"
          disabled={verifying}
          className="w-full py-2.5 bg-indigo-600 text-white font-semibold rounded-lg text-sm hover:bg-indigo-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
        >
          {verifying ? (
            <>
              <Spinner size="sm" /> Verifying…
            </>
          ) : (
            "Verify & Continue"
          )}
        </button>
      </form>

      <div className="flex items-center justify-between text-xs pt-1">
        <button
          type="button"
          onClick={onBack}
          className="text-slate-500 hover:text-slate-800 font-medium"
        >
          {backLabel}
        </button>

        <button
          type="button"
          disabled={resending || cooldown > 0}
          onClick={handleResend}
          className="text-indigo-600 font-semibold hover:underline disabled:text-slate-400 disabled:no-underline disabled:cursor-not-allowed"
        >
          {resending
            ? "Sending…"
            : cooldown > 0
            ? `Resend OTP (${cooldown}s)`
            : "Resend OTP"}
        </button>
      </div>
    </div>
  );
};

export default OtpVerificationForm;
