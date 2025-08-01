const logger = require('./logger');
const { UploadError } = require('../utils/errors');

const errorHandler = (error, req, res, next) => {
  if (error instanceof UploadError) {
    logger.warn('Upload error occurred', {
      error: error.message,
      code: error.code,
      context: error.context,
      uploadId: error.context.uploadId,
      requestId: req.requestId,
      url: req.originalUrl,
      method: req.method,
      component: 'errorHandler'
    });
    
    return res.status(400).json({
      error: error.message,
      code: error.code,
      uploadId: error.context.uploadId
    });
  }
  
  if (error.name === 'ValidationError' && error.errors) {
    logger.warn('Validation error occurred', {
      error: error.message,
      errors: error.errors,
      requestId: req.requestId,
      url: req.originalUrl,
      method: req.method,
      component: 'errorHandler'
    });
    
    return res.status(400).json({
      error: 'Validation failed',
      details: error.errors
    });
  }
  
  if (error.name === 'MulterError') {
    logger.warn('File upload error occurred', {
      error: error.message,
      code: error.code,
      field: error.field,
      requestId: req.requestId,
      url: req.originalUrl,
      method: req.method,
      component: 'errorHandler'
    });
    
    let message = 'File upload error';
    if (error.code === 'LIMIT_FILE_SIZE') {
      message = 'File size exceeds limit';
    } else if (error.code === 'LIMIT_UNEXPECTED_FILE') {
      message = 'Unexpected file field';
    } else if (error.code === 'LIMIT_FILE_COUNT') {
      message = 'Too many files uploaded';
    }
    
    return res.status(400).json({
      error: message,
      code: error.code
    });
  }
  
  if (error.name === 'JsonWebTokenError') {
    logger.warn('JWT error occurred', {
      error: error.message,
      requestId: req.requestId,
      url: req.originalUrl,
      method: req.method,
      component: 'errorHandler'
    });
    
    return res.status(401).json({
      error: 'Invalid token'
    });
  }
  
  if (error.name === 'TokenExpiredError') {
    logger.warn('JWT token expired', {
      requestId: req.requestId,
      url: req.originalUrl,
      method: req.method,
      component: 'errorHandler'
    });
    
    return res.status(401).json({
      error: 'Token expired'
    });
  }
  
  logger.error('Unexpected error', { 
    error: error.message, 
    stack: error.stack,
    requestId: req.requestId,
    url: req.originalUrl,
    method: req.method,
    component: 'errorHandler'
  });
  
  res.status(500).json({ 
    error: 'Internal server error',
    requestId: req.requestId
  });
};

module.exports = errorHandler;