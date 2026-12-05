exports.fail = (status, message, code) => Object.assign(new Error(message), { status, code });
exports.wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
exports.isId = (s) => /^[a-f\d]{24}$/i.test(String(s));
exports.notFound = (req, res) => res.status(404).json({ message: 'Route not found' });

// eslint-disable-next-line no-unused-vars
exports.errorHandler = (err, req, res, next) => {
  let status = err.status || 500;
  let message = err.message;
  if (err.name === 'CastError') { status = 400; message = 'Invalid identifier'; }
  else if (err.name === 'ValidationError') status = 400;
  else if (err.code === 11000) { status = 409; message = 'Duplicate value'; }
  else if (err.type === 'entity.parse.failed') { status = 400; message = 'Malformed JSON'; }
  if (status >= 500) { console.error(err); message = 'Internal server error'; }
  res.status(status).json({ message, code: err.code });
};
