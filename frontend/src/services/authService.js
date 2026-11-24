import api from "./api.js";

/**
 * Authentication service functions.
 * Components call these instead of making direct Axios calls,
 * keeping API logic out of UI components.
 */

/** Register a new user account (sends verification OTP to email) */
export const register = async ({ name, email, password }) => {
  const { data } = await api.post("/auth/register", { name, email, password });
  return data; // { success, requiresVerification, email, message, deliveredVia, devOtpPreview? }
};

/** Verify signup OTP and receive JWT + user */
export const verifyOtp = async ({ email, otp }) => {
  const { data } = await api.post("/auth/verify-otp", { email, otp });
  return data; // { success, token, user }
};

/** Resend email verification OTP */
export const resendOtp = async ({ email }) => {
  const { data } = await api.post("/auth/resend-otp", { email });
  return data; // { success, email, message, deliveredVia, devOtpPreview? }
};

/** Login with email and password */
export const login = async ({ email, password }) => {
  const { data } = await api.post("/auth/login", { email, password });
  return data; // { success, token, user }
};

/** Fetch the currently authenticated user's profile */
export const getMe = async () => {
  const { data } = await api.get("/auth/me");
  return data; // { success, user }
};
