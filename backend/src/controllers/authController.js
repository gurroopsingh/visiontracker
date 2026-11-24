import User from "../models/User.js";
import generateToken from "../utils/generateToken.js";
import logger from "../utils/logger.js";
import {
  generateOtp,
  hashOtp,
  verifyOtpHash,
  sendOtpEmail,
  sendWelcomeEmail,
  OTP_TTL_MS,
  OTP_RESEND_COOLDOWN_MS,
  OTP_MAX_ATTEMPTS,
} from "../utils/emailService.js";

const assignAndSendOtp = async (user, purpose = "signup") => {
  const otp = generateOtp();
  user.emailOtpHash = hashOtp(otp);
  user.emailOtpExpiresAt = new Date(Date.now() + OTP_TTL_MS);
  user.emailOtpAttempts = 0;
  user.emailOtpLastSentAt = new Date();
  await user.save();

  return sendOtpEmail({
    to: user.email,
    name: user.name,
    otp,
    purpose,
  });
};

const getCooldownRemainingMs = (user) => {
  const lastSent = user.emailOtpLastSentAt?.getTime() || 0;
  return Math.max(0, OTP_RESEND_COOLDOWN_MS - (Date.now() - lastSent));
};

/**
 * @desc    Register a new user and send an email verification OTP
 * @route   POST /api/auth/register
 * @access  Public
 */
const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body;
    const normalizedEmail = email?.trim().toLowerCase();

    if (!name || !normalizedEmail || !password) {
      res.statusCode = 400;
      throw new Error("Please provide name, email, and password.");
    }

    if (password.length < 6) {
      res.statusCode = 400;
      throw new Error("Password must be at least 6 characters.");
    }

    const existingUser = await User.findOne({ email: normalizedEmail }).select(
      "+emailOtpLastSentAt"
    );

    if (existingUser && existingUser.isVerified) {
      res.statusCode = 400;
      throw new Error("An account with this email already exists.");
    }

    let user = existingUser;
    let createdFreshUser = false;

    if (user) {
      const waitMs = getCooldownRemainingMs(user);
      if (waitMs > 0) {
        res.statusCode = 429;
        throw new Error(
          `Please wait ${Math.ceil(waitMs / 1000)}s before requesting another verification code.`
        );
      }
      user.name = name;
      user.password = password;
    } else {
      user = new User({
        name,
        email: normalizedEmail,
        password,
        isVerified: false,
      });
      createdFreshUser = true;
    }

    let delivery;
    try {
      delivery = await assignAndSendOtp(user, "signup");
    } catch (mailError) {
      if (createdFreshUser && user._id) {
        await User.deleteOne({ _id: user._id }).catch(() => {});
      }
      res.statusCode = 502;
      throw new Error(`Failed to send verification email: ${mailError.message}`);
    }

    res.status(201).json({
      success: true,
      requiresVerification: true,
      message:
        delivery.deliveredVia === "smtp"
          ? `Verification OTP sent to ${user.email}.`
          : `Dev mode: SMTP not configured. Use OTP printed in backend logs.`,
      email: user.email,
      deliveredVia: delivery.deliveredVia,
      ...(delivery.devOtpPreview ? { devOtpPreview: delivery.devOtpPreview } : {}),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Verify signup or sign-in OTP and issue JWT token
 * @route   POST /api/auth/verify-otp
 * @access  Public
 */
const verifyOtp = async (req, res, next) => {
  try {
    const normalizedEmail = req.body.email?.trim().toLowerCase();
    const otp = String(req.body.otp || "").trim();

    if (!normalizedEmail || !/^\d{6}$/.test(otp)) {
      res.statusCode = 400;
      throw new Error("Please provide your email and a valid 6-digit OTP.");
    }

    const user = await User.findOne({ email: normalizedEmail }).select(
      "+emailOtpHash +emailOtpExpiresAt +emailOtpAttempts"
    );

    if (!user) {
      res.statusCode = 404;
      throw new Error("No account found for this email.");
    }

    if (
      !user.emailOtpHash ||
      !user.emailOtpExpiresAt ||
      user.emailOtpExpiresAt.getTime() < Date.now()
    ) {
      res.statusCode = 400;
      throw new Error("OTP has expired or was not requested. Please request a new code.");
    }

    if ((user.emailOtpAttempts || 0) >= OTP_MAX_ATTEMPTS) {
      res.statusCode = 429;
      throw new Error("Too many incorrect OTP attempts. Please request a new code.");
    }

    if (!verifyOtpHash(otp, user.emailOtpHash)) {
      user.emailOtpAttempts = (user.emailOtpAttempts || 0) + 1;
      await user.save();
      res.statusCode = 400;
      throw new Error("Invalid OTP. Please check the code and try again.");
    }

    const isNewRegistration = !user.isVerified;

    user.isVerified = true;
    user.emailOtpHash = null;
    user.emailOtpExpiresAt = null;
    user.emailOtpAttempts = 0;
    await user.save();

    if (isNewRegistration) {
      setImmediate(() => {
        sendWelcomeEmail({ to: user.email, name: user.name }).catch((mailError) => {
          logger.warn(`Failed to send welcome email to ${user.email}: ${mailError.message}`, {
            event: "welcome_email_error",
            to: user.email,
          });
        });
      });
    }

    const token = generateToken(user._id);

    res.status(200).json({
      success: true,
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Resend signup or sign-in verification OTP
 * @route   POST /api/auth/resend-otp
 * @access  Public
 */
const resendOtp = async (req, res, next) => {
  try {
    const normalizedEmail = req.body.email?.trim().toLowerCase();
    if (!normalizedEmail) {
      res.statusCode = 400;
      throw new Error("Please provide an email address.");
    }

    const user = await User.findOne({ email: normalizedEmail }).select(
      "+emailOtpLastSentAt"
    );

    if (!user) {
      res.statusCode = 404;
      throw new Error("No account found with this email.");
    }

    const waitMs = getCooldownRemainingMs(user);
    if (waitMs > 0) {
      res.statusCode = 429;
      throw new Error(`Please wait ${Math.ceil(waitMs / 1000)}s before requesting another OTP.`);
    }

    const purpose = user.isVerified ? "login" : "signup";
    let delivery;
    try {
      delivery = await assignAndSendOtp(user, purpose);
    } catch (mailError) {
      res.statusCode = 502;
      throw new Error(`Failed to resend verification email: ${mailError.message}`);
    }

    res.status(200).json({
      success: true,
      message:
        delivery.deliveredVia === "smtp"
          ? `A new OTP has been sent to ${user.email}.`
          : `Dev mode: SMTP not configured. Use OTP printed in backend logs.`,
      email: user.email,
      deliveredVia: delivery.deliveredVia,
      ...(delivery.devOtpPreview ? { devOtpPreview: delivery.devOtpPreview } : {}),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Login a user — validates password then issues Sign-In OTP
 *          (placeholder dev admin admin@visiontracker.edu.in signs in directly)
 * @route   POST /api/auth/login
 * @access  Public
 */
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const normalizedEmail = email?.trim().toLowerCase();

    if (!normalizedEmail || !password) {
      res.statusCode = 400;
      throw new Error("Please provide email and password.");
    }

    const user = await User.findOne({ email: normalizedEmail }).select(
      "+password +emailOtpHash +emailOtpExpiresAt +emailOtpLastSentAt"
    );

    if (!user || !(await user.comparePassword(password))) {
      res.statusCode = 401;
      throw new Error("Invalid email or password.");
    }

    // Keep placeholder dev admin password-only so it never sends OTP to a non-existent domain
    const isPlaceholderAdmin =
      user.role === "admin" && user.email === "admin@visiontracker.edu.in";
    if (isPlaceholderAdmin && user.isVerified) {
      const token = generateToken(user._id);
      return res.status(200).json({
        success: true,
        token,
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
      });
    }

    // Reuse an already-valid OTP sent within the cooldown window instead of spamming
    const waitMs = getCooldownRemainingMs(user);
    const hasActiveOtp =
      user.emailOtpHash &&
      user.emailOtpExpiresAt &&
      user.emailOtpExpiresAt.getTime() > Date.now();
    if (hasActiveOtp && waitMs > 0) {
      return res.status(200).json({
        success: true,
        requiresOtp: true,
        requiresVerification: !user.isVerified,
        cooldownRemainingSec: Math.ceil(waitMs / 1000),
        email: user.email,
        message: `Enter the OTP recently sent to ${user.email}.`,
      });
    }

    const purpose = user.isVerified ? "login" : "signup";
    let delivery;
    try {
      delivery = await assignAndSendOtp(user, purpose);
    } catch (mailError) {
      res.statusCode = 502;
      throw new Error(`Failed to send sign-in OTP email: ${mailError.message}`);
    }

    res.status(200).json({
      success: true,
      requiresOtp: true,
      requiresVerification: !user.isVerified,
      cooldownRemainingSec: Math.ceil(OTP_RESEND_COOLDOWN_MS / 1000),
      email: user.email,
      deliveredVia: delivery.deliveredVia,
      message:
        delivery.deliveredVia === "smtp"
          ? `Sign-in OTP sent to ${user.email}.`
          : `Dev mode: SMTP not configured. Use OTP printed in backend logs.`,
      ...(delivery.devOtpPreview ? { devOtpPreview: delivery.devOtpPreview } : {}),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get authenticated user profile
 * @route   GET /api/auth/me
 * @access  Private (requires protect middleware)
 */
const getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);

    res.status(200).json({
      success: true,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    next(error);
  }
};

export { register, verifyOtp, resendOtp, login, getMe };
