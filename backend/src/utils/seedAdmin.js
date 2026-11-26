import User from "../models/User.js";
import logger from "../utils/logger.js";

/**
 * Ensures at least one admin account exists in development/initial setup.
 * Uses ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_NAME from environment variables
 * when configured, falling back to safe local-dev defaults in non-production
 * or if no admin exists yet.
 */
const seedAdmin = async () => {
  try {
    // Ensure any pre-existing admin records are marked verified for OTP login gating
    await User.updateMany(
      { role: "admin", isVerified: { $ne: true } },
      { $set: { isVerified: true } }
    );

    const existingAdmin = await User.exists({ role: "admin" });
    if (existingAdmin) return;

    const email = (process.env.ADMIN_EMAIL || "admin@visiontracker.edu.in").toLowerCase().trim();
    const password = process.env.ADMIN_PASSWORD || "Admin@123";
    const name = (process.env.ADMIN_NAME || "Campus Admin").trim();

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      existingUser.role = "admin";
      existingUser.isVerified = true;
      await existingUser.save();
      logger.info(`Promoted existing user to admin: ${email}`, {
        event: "admin_promoted_seed",
        email,
      });
      return;
    }

    await User.create({
      name,
      email,
      password,
      role: "admin",
      isVerified: true,
    });

    logger.info(`Seeded default admin account: ${email}`, {
      event: "admin_seeded",
      email,
    });
  } catch (error) {
    logger.warn(`Failed to seed default admin account: ${error.message}`, {
      event: "admin_seed_error",
    });
  }
};

export default seedAdmin;
