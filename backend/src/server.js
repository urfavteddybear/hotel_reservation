const express = require('express');
const { loadConfig } = require('./config');
const { createPool } = require('./db');
const { createSecurityMiddleware } = require('./middleware/security');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
const { createHealthRouter } = require('./routes/health');
const { createRoomsRouter } = require('./routes/rooms');
const { createReservationsRouter } = require('./routes/reservations');

function buildApp(config, pool) {
  const app = express();
  const { helmetMiddleware, apiLimiter, writeLimiter, originGuard } =
    createSecurityMiddleware(config);

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(helmetMiddleware);
  app.use(originGuard);
  app.use('/api', apiLimiter);
  app.use(express.json({ limit: '16kb', strict: true }));

  app.use('/api/health', createHealthRouter(pool));
  app.use('/api/rooms', createRoomsRouter(pool));
  app.use('/api/reservations', createReservationsRouter(pool, writeLimiter));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

async function start() {
  const config = loadConfig();
  const pool = createPool(config.db);
  const app = buildApp(config, pool);

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`Reservation API listening on port ${config.port}`);
  });

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, closing HTTP server and DB pool...`);

    server.close(async () => {
      try {
        await pool.end();
      } catch (err) {
        console.error('Error closing DB pool:', err.message);
      }
      process.exit(0);
    });

    setTimeout(() => process.exit(1), 10000).unref();
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((err) => {
  console.error('Failed to start API:', err.message);
  process.exit(1);
});
