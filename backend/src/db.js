const mysql = require('mysql2/promise');

function createPool(dbConfig) {
  return mysql.createPool({
    host: dbConfig.host,
    port: dbConfig.port,
    database: dbConfig.name,
    user: dbConfig.user,
    password: dbConfig.password,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    connectTimeout: 5000,
    // Keep DATE values as YYYY-MM-DD strings so timezone shifts never alter stay dates.
    dateStrings: true,
    multipleStatements: false
  });
}

module.exports = { createPool };
