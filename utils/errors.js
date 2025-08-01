class UploadError extends Error {
  constructor(code, message, context = {}) {
    super(message);
    this.code = code;
    this.context = context;
    this.name = 'UploadError';
  }
}

class ValidationError extends UploadError {
  constructor(message, context = {}) {
    super('VALIDATION_ERROR', message, context);
    this.name = 'ValidationError';
  }
}

class NotFoundError extends UploadError {
  constructor(message, context = {}) {
    super('NOT_FOUND', message, context);
    this.name = 'NotFoundError';
  }
}

class DatabaseError extends UploadError {
  constructor(message, context = {}) {
    super('DATABASE_ERROR', message, context);
    this.name = 'DatabaseError';
  }
}

class S3Error extends UploadError {
  constructor(message, context = {}) {
    super('S3_ERROR', message, context);
    this.name = 'S3Error';
  }
}

module.exports = {
  UploadError,
  ValidationError,
  NotFoundError,
  DatabaseError,
  S3Error
};