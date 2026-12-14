const fs = require('node:fs');

function readSecret(envKey, fileEnvKey) {
  const filePath = process.env[fileEnvKey];
  if (filePath && fs.existsSync(filePath)) {
    return fs.readFileSync(filePath, 'utf8').trim();
  }
  return process.env[envKey] ? process.env[envKey].trim() : '';
}

function requireNonEmpty(value, name) {
  if (!value) {
    throw new Error(`Missing required configuration: ${name}`);
  }
  return value;
}

function loadConfig() {
  const port = Number.parseInt(process.env.PORT || '3000', 10);
  const dbPort = Number.parseInt(process.env.DB_PORT || '3306', 10);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid PORT configuration');
  }
  if (!Number.isInteger(dbPort) || dbPort < 1 || dbPort > 65535) {
    throw new Error('Invalid DB_PORT configuration');
  }

  return {
    env: process.env.NODE_ENV || 'production',
    port,
    allowedOrigin: (process.env.ALLOWED_ORIGIN || '').trim(),
    db: {
      host: requireNonEmpty((process.env.DB_HOST || '').trim(), 'DB_HOST'),
      port: dbPort,
      name: requireNonEmpty((process.env.DB_NAME || '').trim(), 'DB_NAME'),
      user: requireNonEmpty((process.env.DB_USER || '').trim(), 'DB_USER'),
      password: requireNonEmpty(readSecret('DB_PASSWORD', 'DB_PASSWORD_FILE'), 'DB_PASSWORD')
    }
  };
}

module.exports = { loadConfig };
