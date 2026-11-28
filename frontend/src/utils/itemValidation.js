/**
 * Validates a contact mobile/phone number string.
 * Allows digits, spaces, hyphens, parentheses, and an optional leading "+".
 */
export const validateMobileNo = (value, { required = true } = {}) => {
  const trimmed = (value || "").trim();
  if (!trimmed) {
    return required ? "Mobile number is required." : null;
  }
  const digits = trimmed.replace(/\D/g, "");
  if (!/^[+]?[\d\s()-]{7,20}$/.test(trimmed) || digits.length < 7 || digits.length > 15) {
    return "Enter a valid mobile number (7–15 digits).";
  }
  return null;
};
