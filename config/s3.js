const { S3Client } = require('@aws-sdk/client-s3');
const logger = require('../middleware/logger');

const createS3Config = () => {
  if (!process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY) {
    logger.error('AWS credentials not configured. Set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY environment variables.');
    return {
      s3: null,
      BUCKET_NAME: null,
      isValid: false
    };
  }

  const s3 = new S3Client({
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
    },
    region: process.env.AWS_REGION || 'us-east-1'
  });

  const BUCKET_NAME = process.env.S3_BUCKET_NAME || 'resumable-upload-bucket';

  return {
    s3,
    BUCKET_NAME,
    isValid: true
  };
};

module.exports = {
  createS3Config
};