import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { login as loginService } from "../services/authService.js";
import Toast from "../components/Toast.jsx";
import Spinner from "../components/Spinner.jsx";
import OtpVerificationForm from "../components/OtpVerificationForm.jsx";

/**
 * LoginPage — controlled form with useState, error + loading state,
 * plus inline OTP verification when an unverified user signs in.
 */
const LoginPage = () => {
  // Controlled form state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // UI state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [pendingVerification, setPendingVerification] = useState(null);

  const { loginUser } = useAuth();
  const navigate = useNavigate();

  const validate = () => {
    if (!email.trim()) return "Email is required.";
    if (!/\S+@\S+\.\S+/.test(email)) return "Enter a valid email address.";
    if (!password) return "Password is required.";
    if (password.length < 6) return "Password must be at least 6 characters.";
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setLoading(true);
    try {
      const data = await loginService({ email, password });
      if (data.token && data.user) {
        loginUser(data.user, data.token);
        navigate("/dashboard");
        return;
      }
      if (data.requiresOtp) {
        setPendingVerification({
          email: data.email || email.trim().toLowerCase(),
          message: data.message,
          devOtpPreview: data.devOtpPreview || "",
          cooldown: data.cooldownRemainingSec ?? 30,
        });
      }
    } catch (err) {
      if (err.data?.requiresVerification) {
        setPendingVerification({
          email: err.data.email || email.trim().toLowerCase(),
          message: err.message,
          devOtpPreview: "",
          cooldown: 0,
        });
        return;
      }
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <Link to="/" className="inline-flex items-center gap-2 justify-center">
            <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center">
              <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z" />
              </svg>
            </div>
            <span className="font-bold text-slate-900 text-xl">VisionTracker</span>
          </Link>
          <h1 className="text-2xl font-bold text-slate-900 mt-6 mb-1">
            {pendingVerification ? "Verify Sign-In OTP" : "Welcome back"}
          </h1>
          <p className="text-sm text-slate-500">
            {pendingVerification
              ? "Enter the 6-digit code sent to your email"
              : "Sign in to your campus account"}
          </p>
        </div>

        {/* Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8">
          {pendingVerification ? (
            <OtpVerificationForm
              email={pendingVerification.email}
              title="Enter Sign-In OTP"
              initialMessage={pendingVerification.message}
              initialDevOtp={pendingVerification.devOtpPreview}
              initialCooldown={pendingVerification.cooldown}
              onVerified={(data) => {
                loginUser(data.user, data.token);
                navigate("/dashboard");
              }}
              onBack={() => setPendingVerification(null)}
              backLabel="← Back to Sign In"
            />
          ) : (
            <>
              {error && (
                <div className="mb-5">
                  <Toast message={error} type="error" onClose={() => setError("")} />
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate className="space-y-5">
                {/* Email */}
                <div>
                  <label htmlFor="login-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Email address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@chitkara.edu.in"
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-shadow"
                  />
                </div>

                {/* Password */}
                <div>
                  <label htmlFor="login-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Password
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-shadow"
                  />
                </div>

                <button
                  id="login-submit"
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 bg-indigo-600 text-white font-semibold rounded-lg text-sm hover:bg-indigo-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                >
                  {loading ? <><Spinner size="sm" /> Signing in…</> : "Sign In"}
                </button>
              </form>
            </>
          )}
        </div>

        <p className="text-center text-sm text-slate-500 mt-6">
          No account yet?{" "}
          <Link to="/register" className="text-indigo-600 font-semibold hover:underline">
            Create one
          </Link>
        </p>
      </div>
    </div>
  );
};

export default LoginPage;
