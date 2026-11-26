import api from "./api.js";

/** Fetch system-wide statistics for the Admin Portal */
export const getAdminStats = async () => {
  const { data } = await api.get("/admin/stats");
  return data;
};

/** Fetch all lost and found items across all users */
export const getAdminItems = async (params = {}) => {
  const { data } = await api.get("/admin/items", { params });
  return data;
};

/** Fetch all registered users with report counts */
export const getAdminUsers = async () => {
  const { data } = await api.get("/admin/users");
  return data;
};

/** Create a new user from the Admin Portal */
export const createAdminUser = async (payload) => {
  const { data } = await api.post("/admin/users", payload);
  return data;
};

/** Update a user's profile, role, verification, or password */
export const updateAdminUser = async (userId, payload) => {
  const { data } = await api.put(`/admin/users/${userId}`, payload);
  return data;
};

/** Update a user's role ("student" | "admin") */
export const updateUserRole = async (userId, role) => {
  const { data } = await api.patch(`/admin/users/${userId}/role`, { role });
  return data;
};

/** Delete a user and all of their items/matches */
export const deleteAdminUser = async (userId) => {
  const { data } = await api.delete(`/admin/users/${userId}`);
  return data;
};

/** Dismiss all community flags on an item */
export const dismissAdminItemFlags = async (itemId) => {
  const { data } = await api.patch(`/admin/items/${itemId}/dismiss-flags`);
  return data;
};

/** Fetch all AI matches across all users */
export const getAdminMatches = async () => {
  const { data } = await api.get("/admin/matches");
  return data;
};
