const crypto = require('crypto');

// Generate a unique request ID for tracking requests across the system
const generateRequestId = () => {
  return 'req_' + crypto.randomBytes(8).toString('hex');
};

const sanitizeData = (data) => {
  if (!data || typeof data !== 'object') return data;
  
  const sensitiveKeys = [
    'password', 'token', 'secret', 'key', 'authorization',
    'accesskey', 'secretkey', 'session', 'credential'
  ];
  
  const sanitized = { ...data };
  
  for (const key in sanitized) {
    if (sensitiveKeys.some(sensitive => key.toLowerCase().includes(sensitive))) {
      sanitized[key] = '[REDACTED]';
    } else if (typeof sanitized[key] === 'object' && sanitized[key] !== null) {
      sanitized[key] = sanitizeData(sanitized[key]);
    }
  }
  
  return sanitized;
};

const formatLogEntry = (level, message, data = {}) => {
  const timestamp = new Date().toISOString();
  const requestId = data.requestId || generateRequestId();
  const sanitizedData = sanitizeData(data);
  
  if (sanitizedData.requestId) {
    delete sanitizedData.requestId;
  }
  
  const logEntry = {
    timestamp,
    level,
    message,
    requestId,
    ...sanitizedData
  };
  
  return JSON.stringify(logEntry);
};

const logger = {
  info: (message, data = {}) => {
    const logEntry = formatLogEntry('info', message, data);
    console.log(logEntry);
  },
  
  warn: (message, data = {}) => {
    const logEntry = formatLogEntry('warn', message, data);
    console.warn(logEntry);
  },
  
  error: (message, data = {}) => {
    const logEntry = formatLogEntry('error', message, data);
    console.error(logEntry);
  },
  
  debug: (message, data = {}) => {
    if (process.env.NODE_ENV === 'development' || process.env.LOG_LEVEL === 'debug') {
      const logEntry = formatLogEntry('debug', message, data);
      console.debug(logEntry);
    }
  },
  
  // Middleware to add request ID to all logs for a request
  requestMiddleware: (req, res, next) => {
    req.requestId = generateRequestId();
    req.logger = {
      info: (message, data = {}) => logger.info(message, { ...data, requestId: req.requestId }),
      warn: (message, data = {}) => logger.warn(message, { ...data, requestId: req.requestId }),
      error: (message, data = {}) => logger.error(message, { ...data, requestId: req.requestId }),
      debug: (message, data = {}) => logger.debug(message, { ...data, requestId: req.requestId })
    };
    next();
  }
};

module.exports = logger;