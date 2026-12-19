import 'dotenv/config';
import http from 'node:http';
import app from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { validateEnvironment } from './config/env.js';
import { closeSocket, initializeSocket } from './realtime/socket.js';

const PORT = Number(process.env.PORT || 5000);
const HOST = process.env.HOST || '0.0.0.0';

/**
 * Bootstrap the TravelPro Backend process:
 * 1. Validate required environment variables (fail fast in production).
 * 2. Connect to MongoDB via Mongoose.
 * 3. Create HTTP server, attach Socket.IO real-time notification transport, and bind PORT.
 * 4. Register SIGINT/SIGTERM handlers so sockets and MongoDB close cleanly on shutdown.
 */
async function startServer() {
  try {
    validateEnvironment();
    const conn = await connectDatabase();
    console.log(
      `MongoDB connected successfully (host: ${conn.connection.host}, db: ${conn.connection.name})`
    );

    const server = http.createServer(app);
    initializeSocket(server);
    server.listen(PORT, HOST, () => {
      console.log(`TravelPro ERP API listening on http://${HOST}:${PORT}`);
    });

    const shutdown = async (signal) => {
      console.log(`Received ${signal}. Shutting down gracefully...`);
      await closeSocket();
      server.close(async () => {
        await disconnectDatabase();
        process.exit(0);
      });
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

startServer();
