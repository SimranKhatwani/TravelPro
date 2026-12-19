import { Server } from 'socket.io';
import { createCorsOriginValidator } from '../config/cors.js';
import { DEFAULT_ROLE_NAMES, resolveAllowedNotificationModules } from '../constants/permissions.js';
import { verifyAndResolveTenantUser } from '../middlewares/authenticate.js';
import { sameObjectId } from '../utils/objectId.js';

let io = null;

/**
 * Initialize authenticated Socket.IO server attached to the Express HTTP server.
 */
export function initializeSocket(httpServer) {
  if (io) return io;

  io = new Server(httpServer, {
    cors: {
      origin: createCorsOriginValidator(),
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const rawAuth = socket.handshake.auth?.token || socket.handshake.headers?.authorization || '';
      const token = rawAuth.startsWith('Bearer ') ? rawAuth.slice(7).trim() : String(rawAuth).trim();
      const resolved = await verifyAndResolveTenantUser(token);
      const isTenantAdmin = resolved.user.role_name === DEFAULT_ROLE_NAMES.TENANT_ADMIN;
      const branchScope =
        resolved.user.branch_id && !isTenantAdmin ? String(resolved.user.branch_id) : null;
      const allowedModules = resolveAllowedNotificationModules(resolved.permissionSet);

      socket.data.auth = {
        userId: String(resolved.user.user_id),
        tenantId: String(resolved.user.tenant_id),
        branchScope,
        allowedModules,
      };
      return next();
    } catch (err) {
      return next(new Error(err?.message || 'Unauthorized socket connection'));
    }
  });

  io.on('connection', (socket) => {
    const auth = socket.data.auth;
    if (auth?.tenantId) {
      socket.join(`tenant:${auth.tenantId}`);
    }
    if (auth?.userId) {
      socket.join(`user:${auth.userId}`);
    }
  });

  return io;
}

export async function closeSocket() {
  if (!io) return;
  const current = io;
  io = null;
  await new Promise((resolve) => {
    current.close(() => resolve());
  });
}

/**
 * Enforce strict tenant, module-permission, branch, and optional user targeting
 * before delivering any real-time notification event to a connected client socket.
 */
function canSocketReceiveNotification(socketAuth, notif) {
  if (!socketAuth || !notif) return false;
  if (String(socketAuth.tenantId) !== String(notif.tenant_id)) return false;
  if (!socketAuth.allowedModules.includes(notif.module)) return false;
  if (socketAuth.branchScope && notif.branch_id && !sameObjectId(notif.branch_id, socketAuth.branchScope)) {
    return false;
  }
  if (notif.user_id && String(notif.user_id) !== String(socketAuth.userId)) {
    return false;
  }
  return true;
}

/**
 * Broadcast a newly created notification only to authorized tenant sockets whose
 * assigned role permissions include the notification's target module and branch.
 */
export async function emitNotificationNew(notif) {
  if (!io || !notif?.tenant_id) return;
  try {
    const sockets = await io.in(`tenant:${String(notif.tenant_id)}`).fetchSockets();
    for (const s of sockets) {
      if (canSocketReceiveNotification(s.data.auth, notif)) {
        s.emit('notification:new', notif);
      }
    }
  } catch {
    // Do not break business mutations on socket delivery errors
  }
}

/**
 * Notify eligible sockets that a specific notification was marked as read.
 */
export async function emitNotificationRead(notif) {
  if (!io || !notif?.tenant_id) return;
  try {
    const sockets = await io.in(`tenant:${String(notif.tenant_id)}`).fetchSockets();
    for (const s of sockets) {
      if (canSocketReceiveNotification(s.data.auth, notif)) {
        s.emit('notification:read', {
          notification_id: String(notif.notification_id || notif._id),
          read_at: notif.read_at || new Date(),
        });
      }
    }
  } catch {
    // Ignore transient socket errors
  }
}

/**
 * Sync bulk "mark all as read" state across open tabs for the acting user or
 * users sharing the acknowledged modules within the tenant.
 */
export async function emitNotificationsReadAll({ tenantId, userId, allowedModules = [] }) {
  if (!io || !tenantId) return;
  try {
    const sockets = await io.in(`tenant:${String(tenantId)}`).fetchSockets();
    for (const s of sockets) {
      const auth = s.data.auth;
      if (!auth) continue;
      if (String(auth.userId) === String(userId) || allowedModules.some((m) => auth.allowedModules.includes(m))) {
        s.emit('notification:read_all', {
          user_id: String(userId),
          modules: allowedModules,
        });
      }
    }
  } catch {
    // Ignore transient socket errors
  }
}
