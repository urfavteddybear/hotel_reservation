class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function notFoundHandler(_req, res) {
  res.status(404).json({ error: 'Endpoint tidak ditemukan.' });
}

function errorHandler(err, _req, res, _next) {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'Format JSON pada request body tidak valid.' });
  }

  if (err instanceof HttpError) {
    return res.status(err.statusCode).json({ error: err.message });
  }

  console.error('Unhandled API error:', {
    name: err.name,
    code: err.code || null,
    message: err.message
  });

  return res.status(500).json({ error: 'Terjadi kesalahan internal pada server.' });
}

module.exports = { HttpError, notFoundHandler, errorHandler };
