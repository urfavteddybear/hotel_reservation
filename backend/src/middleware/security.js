const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

function createSecurityMiddleware(config) {
  const helmetMiddleware = helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"]
      }
    },
    crossOriginEmbedderPolicy: false
  });

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 150,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Terlalu banyak permintaan. Coba lagi beberapa menit lagi.' }
  });

  const writeLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Batas pembuatan atau perubahan reservasi tercapai sementara.' }
  });

  function originGuard(req, res, next) {
    const origin = req.headers.origin;
    if (!origin) {
      return next();
    }

    // Same-origin traffic goes through Nginx; reject unexpected browser origins when configured.
    if (config.allowedOrigin && origin === config.allowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', config.allowedOrigin);
      res.setHeader('Vary', 'Origin');
      return next();
    }

    const hostOrigin = req.headers.host ? `${req.protocol}://${req.headers.host}` : '';
    if (hostOrigin && origin === hostOrigin) {
      return next();
    }

    return res.status(403).json({ error: 'Origin tidak diizinkan.' });
  }

  return { helmetMiddleware, apiLimiter, writeLimiter, originGuard };
}

module.exports = { createSecurityMiddleware };
