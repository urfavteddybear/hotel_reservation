const express = require('express');

function createHealthRouter(pool) {
  const router = express.Router();

  router.get('/', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      return res.status(200).json({
        status: 'ok',
        database: 'connected',
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      console.error('Health check DB error:', err.message);
      return res.status(503).json({
        status: 'error',
        database: 'disconnected'
      });
    }
  });

  return router;
}

module.exports = { createHealthRouter };
