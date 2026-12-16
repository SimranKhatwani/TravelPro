import 'dotenv/config';
import app from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { validateEnvironment } from './config/env.js';

const PORT = Number(process.env.PORT || 5000);
const HOST = process.env.HOST || '0.0.0.0';

async function startServer() {
  try {
    validateEnvironment();
    const conn = await connectDatabase();
    console.log(
      `MongoDB connected successfully (host: ${conn.connection.host}, db: ${conn.connection.name})`
    );

    const server = app.listen(PORT, HOST, () => {
      console.log(`TravelPro ERP API listening on http://${HOST}:${PORT}`);
    });

    const shutdown = async (signal) => {
      console.log(`Received ${signal}. Shutting down gracefully...`);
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
