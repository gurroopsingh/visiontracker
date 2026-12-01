import api from "./api.js";

/** Fetch persisted notifications and unread count for the logged-in user */
export const getNotifications = async (limit = 30) => {
  const { data } = await api.get("/notifications", { params: { limit } });
  return data; // { success, unreadCount, count, notifications }
};

/** Mark a single notification as read */
export const markNotificationAsRead = async (id) => {
  const { data } = await api.patch(`/notifications/${id}/read`);
  return data; // { success, unreadCount, notification }
};

/** Mark all notifications as read for the logged-in user */
export const markAllNotificationsAsRead = async () => {
  const { data } = await api.patch("/notifications/read-all");
  return data; // { success, unreadCount }
};
