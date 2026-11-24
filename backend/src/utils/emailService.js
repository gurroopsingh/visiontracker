import crypto from "crypto";
import nodemailer from "nodemailer";
import logger from "./logger.js";

const OTP_EXPIRY_MINUTES = 10;

/** Generate a cryptographically random 6-digit numeric OTP. */
export const generateOtp = () => String(crypto.randomInt(100000, 1000000));

/** SHA-256 hash an OTP before storing in MongoDB. */
export const hashOtp = (otp) =>
  crypto.createHash("sha256").update(String(otp)).digest("hex");

/** Constant-time comparison between a plain OTP and stored SHA-256 hash. */
export const verifyOtpHash = (plainOtp, storedHash) => {
  if (!plainOtp || !storedHash) return false;
  const candidate = Buffer.from(hashOtp(plainOtp), "hex");
  const expected = Buffer.from(storedHash, "hex");
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
};

const isSmtpConfigured = () =>
  Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

const createTransporter = () =>
  nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

const escapeHtml = (str) =>
  String(str || "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));

const deliverEmail = async ({ to, subject, text, html, eventName, devMessage }) => {
  const from =
    process.env.SMTP_FROM || process.env.SMTP_USER || "VisionTracker <no-reply@visiontracker.edu.in>";

  if (isSmtpConfigured()) {
    const transporter = createTransporter();
    await transporter.sendMail({ from, to, subject, text, html });
    logger.info(`${eventName} sent via SMTP`, { event: eventName, to });
    return { deliveredVia: "smtp" };
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("Email service is not configured (missing SMTP_HOST, SMTP_USER, SMTP_PASS).");
  }

  logger.warn(devMessage, { event: `${eventName}_dev_fallback`, to });
  return { deliveredVia: "console" };
};

/**
 * Send a 6-digit verification or sign-in OTP email.
 * Uses SMTP via Nodemailer when SMTP_HOST/USER/PASS are set;
 * in non-production without SMTP configured, logs the OTP for local testing.
 */
export const sendOtpEmail = async ({ to, name, otp, purpose = "signup" }) => {
  const safeName = escapeHtml(name || "there");
  const isLogin = purpose === "login";
  const subject = isLogin
    ? "VisionTracker Sign-In — Verification Code"
    : "Verify your VisionTracker account — OTP Code";
  const heading = isLogin ? "VisionTracker Sign-In OTP" : "VisionTracker Email Verification";
  const promptLine = isLogin
    ? "Enter this 6-digit code to finish signing in:"
    : "Enter this 6-digit code to verify your email address:";

  const text = [
    `Hi ${name || "there"},`,
    "",
    `Your VisionTracker ${isLogin ? "sign-in" : "email verification"} code is: ${otp}`,
    `This code expires in ${OTP_EXPIRY_MINUTES} minutes.`,
    "",
    "If you didn't request this, you can safely ignore this email.",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
      <h2 style="color: #4f46e5; margin: 0 0 12px;">${heading}</h2>
      <p style="color: #334155; font-size: 14px;">Hi ${safeName},</p>
      <p style="color: #334155; font-size: 14px;">${promptLine}</p>
      <div style="background: #eef2ff; border-radius: 8px; padding: 16px; text-align: center; margin: 20px 0;">
        <span style="font-size: 28px; font-weight: 700; letter-spacing: 6px; color: #3730a3;">${otp}</span>
      </div>
      <p style="color: #64748b; font-size: 12px;">This code expires in ${OTP_EXPIRY_MINUTES} minutes.</p>
    </div>
  `;

  const result = await deliverEmail({
    to,
    subject,
    text,
    html,
    eventName: "otp_email",
    devMessage: `SMTP not configured — DEV OTP for ${to}: ${otp}`,
  });

  return result.deliveredVia === "console"
    ? { ...result, devOtpPreview: otp }
    : result;
};

/**
 * Send a welcome email after a newly registered user verifies their email.
 */
export const sendWelcomeEmail = async ({ to, name }) => {
  const safeName = escapeHtml(name || "there");
  const appUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
  const subject = "Welcome to VisionTracker — Campus Lost & Found";

  const text = [
    `Welcome to VisionTracker, ${name || "there"}!`,
    "",
    "Your campus account is now verified and active.",
    "You can report lost or found items with photos, get real-time AI match alerts, and connect safely with finders or owners.",
    "",
    `Open Dashboard: ${appUrl}/dashboard`,
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
      <h2 style="color: #4f46e5; margin: 0 0 12px;">Welcome to VisionTracker!</h2>
      <p style="color: #334155; font-size: 14px; line-height: 1.5;">Hi ${safeName},</p>
      <p style="color: #334155; font-size: 14px; line-height: 1.5;">
        Your email is verified and your account is ready. Report lost or found items with a photo, receive real-time AI image match notifications, and contact owners directly.
      </p>
      <div style="margin: 24px 0; text-align: center;">
        <a href="${appUrl}/dashboard" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 12px 24px; border-radius: 8px;">
          Go to Dashboard
        </a>
      </div>
      <p style="color: #64748b; font-size: 12px; margin: 0;">
        VisionTracker — Campus Lost &amp; Found
      </p>
    </div>
  `;

  return deliverEmail({
    to,
    subject,
    text,
    html,
    eventName: "welcome_email",
    devMessage: `SMTP not configured — DEV Welcome Email for ${to}`,
  });
};

export const OTP_TTL_MS = OTP_EXPIRY_MINUTES * 60 * 1000;
export const OTP_RESEND_COOLDOWN_MS = 30 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
