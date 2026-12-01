import Notification from "../models/Notification.js";
import { emitToUser } from "../config/socket.js";
import logger from "./logger.js";

/**
 * Persist a notification in MongoDB (deduplicated when dedupeKey is provided)
 * and push it in real time to the recipient via Socket.IO.
 */
export const createAndEmitNotification = async ({
  userId,
  type = "info",
  title = "Notification",
  message,
  link = "/dashboard",
  itemId = null,
  foundItemId = null,
  matchId = null,
  dedupeKey = null,
}) => {
  if (!userId || !message) return null;

  try {
    let notificationDoc = null;
    let isNew = true;

    const payload = {
      user: userId,
      type,
      title,
      message,
      link,
      itemId,
      foundItemId,
      matchId,
      ...(dedupeKey ? { dedupeKey } : {}),
    };

    if (dedupeKey) {
      const result = await Notification.findOneAndUpdate(
        { user: userId, dedupeKey },
        { $setOnInsert: payload },
        { upsert: true, new: true, includeResultMetadata: true, setDefaultsOnInsert: true }
      );
      notificationDoc = result.value;
      isNew = Boolean(result.lastErrorObject?.upserted);
    } else {
      notificationDoc = await Notification.create(payload);
    }

    if (!notificationDoc || !isNew) {
      return notificationDoc;
    }

    const serialized = {
      _id: notificationDoc._id,
      user: notificationDoc.user,
      type: notificationDoc.type,
      title: notificationDoc.title,
      message: notificationDoc.message,
      link: notificationDoc.link,
      itemId: notificationDoc.itemId,
      foundItemId: notificationDoc.foundItemId,
      matchId: notificationDoc.matchId,
      read: notificationDoc.read,
      readAt: notificationDoc.readAt,
      createdAt: notificationDoc.createdAt,
    };

    emitToUser(String(userId), "notification", serialized);
    return serialized;
  } catch (error) {
    if (error?.code === 11000) {
      return null;
    }
    logger.warn(`Failed to create/emit notification: ${error.message}`, {
      event: "notification_emit_error",
      userId: String(userId),
      type,
    });
    return null;
  }
};
