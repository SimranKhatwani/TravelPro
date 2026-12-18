import { Server } from 'socket.io';
import { DEFAULT_ROLE_NAMES, resolveAllowedNotificationModules } from '../constants/permissions.js';
import { verifyAndResolveTenantUser } from '../middlewares/authenticate.js';
import { sameObjectId } from '../utils/objectId.js';

let io = null;

function resolveAllowedOrigins() {
  const origins = [
    process.env.CORS_ORIGIN,
    process.env.CLIENT_URL,
    process.env.TENANT_PORTAL_URL,
  ]
    .filter(Boolean)
    .flatMap((v) => String(v).split(','))
    .map((s) => s.trim())
    .filter(Boolean);

  if (process.env.NODE_ENV !== 'production') {
    origins.push(
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://localhost:5173',
      'http://127.0.0.1:5173'
    );
  }
  return new Set(origins);
}

/**
 * Initialize authenticated Socket.IO server attached to the Express HTTP server.
 */
export function initializeSocket(httpServer) {
  if (io) return io;

  const allowedOriginSet = resolveAllowedOrigins();
  io = new Server(httpServer, {
    cors: {
      origin(origin, callback) {
        if (!origin || allowedOriginSet.size === 0 || allowedOriginSet.has(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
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
