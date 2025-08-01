const crypto = require('crypto');
const { docClient, TABLE_NAME } = require('../config/dynamodb');
const { createS3Config } = require('../config/s3');
const { PutCommand, GetCommand, UpdateCommand, DeleteCommand } = require('@aws-sdk/lib-dynamodb');
const logger = require('../middleware/logger');
const { ValidationError, NotFoundError, DatabaseError } = require('../utils/errors');

const { s3, BUCKET_NAME, isValid } = createS3Config();

if (!isValid) {
  logger.error('S3 configuration validation failed', {
    component: 'uploadController',
    impact: 'Upload functionality will be limited'
  });
}

const generateUploadId = () => {
  return 'upload_' + crypto.randomBytes(12).toString('hex');
};

exports.initiateUpload = async (req, res, next) => {
  try {
    const { filename, filetype, filesize } = req.body;
    
    if (!filename || !filetype || !filesize) {
      throw new ValidationError('Missing required fields', {
        providedFields: { filename: !!filename, filetype: !!filetype, filesize: !!filesize }
      });
    }
    
    const uploadId = generateUploadId();
    const s3Key = `uploads/${uploadId}/${filename}`;
    
    const chunkSize = 5242880; // 5MB
    const totalChunks = Math.ceil(filesize / chunkSize);
    
    const ttl = Math.floor(Date.now() / 1000) + (24 * 60 * 60);
    
    const upload = {
      uploadId,
      filename,
      filetype,
      filesize,
      chunkSize,
      totalChunks,
      uploadedChunks: [],
      status: 'pending',
      s3Key,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ttl
    };
    
    try {
      await docClient.send(new PutCommand({
        TableName: TABLE_NAME,
        Item: upload
      }));
    } catch (dbError) {
      throw new DatabaseError('Failed to save upload record', {
        uploadId,
        originalError: dbError.message
      });
    }
    
    logger.info('Upload initiated', {
      uploadId,
      filename,
      filesize,
      filetype,
      chunkSize,
      totalChunks,
      component: 'uploadController',
      function: 'initiateUpload'
    });
    
    res.status(201).json({
      uploadId,
      chunkSize,
      totalChunks,
      s3Key
    });
  } catch (error) {
    next(error);
  }
};

exports.getStatus = async (req, res, next) => {
  try {
    const { uploadId } = req.params;
    
    let result;
    try {
      result = await docClient.send(new GetCommand({
        TableName: TABLE_NAME,
        Key: { uploadId }
      }));
    } catch (dbError) {
      throw new DatabaseError('Failed to retrieve upload record', {
        uploadId,
        originalError: dbError.message
      });
    }
    
    if (!result.Item) {
      throw new NotFoundError('Upload not found', { uploadId });
    }
    
    const upload = result.Item;
    
    const uploadedBytes = upload.uploadedChunks.length * upload.chunkSize;
    const progress = upload.totalChunks > 0 ? (uploadedBytes / upload.filesize) * 100 : 0;
    
    res.json({
      uploadId: upload.uploadId,
      filename: upload.filename,
      filetype: upload.filetype,
      filesize: upload.filesize,
      chunkSize: upload.chunkSize,
      totalChunks: upload.totalChunks,
      uploadedChunks: upload.uploadedChunks,
      status: upload.status,
      uploadedBytes,
      progress: Math.round(progress * 100) / 100,
      createdAt: upload.createdAt,
      updatedAt: upload.updatedAt
    });
  } catch (error) {
    next(error);
  }
};

exports.updateStatus = async (req, res, next) => {
  try {
    const { uploadId } = req.params;
    const { status } = req.body;
    
    const validStatuses = ['paused', 'uploading'];
    if (!validStatuses.includes(status)) {
      throw new ValidationError('Invalid status', {
        uploadId,
        status,
        validStatuses
      });
    }
    
    let result;
    try {
      result = await docClient.send(new UpdateCommand({
        TableName: TABLE_NAME,
        Key: { uploadId },
        UpdateExpression: 'SET #status = :status, #updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#status': 'status',
          '#updatedAt': 'updatedAt'
        },
        ExpressionAttributeValues: {
          ':status': status,
          ':updatedAt': new Date().toISOString()
        },
        ReturnValues: 'ALL_NEW'
      }));
    } catch (dbError) {
      throw new DatabaseError('Failed to update upload status', {
        uploadId,
        status,
        originalError: dbError.message
      });
    }
    
    logger.info('Upload status updated', {
      uploadId,
      status,
      component: 'uploadController',
      function: 'updateStatus'
    });
    
    res.json({
      uploadId: result.Attributes.uploadId,
      status: result.Attributes.status
    });
  } catch (error) {
    next(error);
  }
};

exports.completeUpload = async (req, res, next) => {
  try {
    const { uploadId } = req.params;
    
    let result;
    try {
      result = await docClient.send(new GetCommand({
        TableName: TABLE_NAME,
        Key: { uploadId }
      }));
    } catch (dbError) {
      throw new DatabaseError('Failed to retrieve upload record for completion', {
        uploadId,
        originalError: dbError.message
      });
    }
    
    if (!result.Item) {
      throw new NotFoundError('Upload not found', { uploadId });
    }
    
    const upload = result.Item;
    
    if (upload.uploadedChunks.length !== upload.totalChunks) {
      throw new ValidationError('Not all chunks have been uploaded', {
        uploadId,
        uploadedChunks: upload.uploadedChunks.length,
        totalChunks: upload.totalChunks,
        missingChunks: upload.totalChunks - upload.uploadedChunks.length
      });
    }
    
    await docClient.send(new UpdateCommand({
      TableName: TABLE_NAME,
      Key: { uploadId },
      UpdateExpression: 'SET #status = :status, #updatedAt = :updatedAt',
      ExpressionAttributeNames: {
        '#status': 'status',
        '#updatedAt': 'updatedAt'
      },
      ExpressionAttributeValues: {
        ':status': 'completed',
        ':updatedAt': new Date().toISOString()
      }
    }));
    
    logger.info('Upload completed', {
      uploadId,
      filename: upload.filename,
      filesize: upload.filesize,
      component: 'uploadController',
      function: 'completeUpload'
    });
    
    res.json({
      uploadId: uploadId,
      status: 'completed',
      message: 'Upload completed successfully'
    });
  } catch (error) {
    next(error);
  }
};

exports.cancelUpload = async (req, res, next) => {
  try {
    const { uploadId } = req.params;
    
    let result;
    try {
      result = await docClient.send(new GetCommand({
        TableName: TABLE_NAME,
        Key: { uploadId }
      }));
    } catch (dbError) {
      throw new DatabaseError('Failed to retrieve upload record for cancellation', {
        uploadId,
        originalError: dbError.message
      });
    }
    
    if (!result.Item) {
      throw new NotFoundError('Upload not found', { uploadId });
    }
    
    await docClient.send(new DeleteCommand({
      TableName: TABLE_NAME,
      Key: { uploadId }
    }));
    
    logger.info('Upload canceled', {
      uploadId,
      filename: result.Item.filename,
      component: 'uploadController',
      function: 'cancelUpload'
    });
    
    res.json({
      uploadId,
      status: 'canceled',
      message: 'Upload canceled successfully'
    });
  } catch (error) {
    next(error);
  }
};