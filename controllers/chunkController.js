const { docClient, TABLE_NAME } = require('../config/dynamodb');
const { createS3Config } = require('../config/s3');
const { GetCommand, UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const { PutObjectCommand } = require('@aws-sdk/client-s3');
const logger = require('../middleware/logger');

const { s3, BUCKET_NAME, isValid } = createS3Config();

if (!isValid) {
  logger.error('S3 configuration validation failed', {
    component: 'chunkController',
    impact: 'Upload functionality will be limited'
  });
}

const executeDynamoDBWithTimeout = async (command, timeoutMs = 10000) => {
  return Promise.race([
    docClient.send(command),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('DynamoDB operation timeout')), timeoutMs)
    )
  ]);
};

const safeUpdateDynamoDB = async (updateCommand, context = '') => {
  try {
    await executeDynamoDBWithTimeout(updateCommand, 5000);
    logger.info('DynamoDB update successful', {
      context,
      component: 'chunkController',
      function: 'safeUpdateDynamoDB'
    });
  } catch (error) {
    logger.error('DynamoDB update failed', {
      context,
      error: error.message,
      stack: error.stack,
      component: 'chunkController',
      function: 'safeUpdateDynamoDB'
    });
  }
};

// Upload a file chunk
exports.uploadChunk = async (req, res) => {
  logger.debug('Chunk upload request received', {
    uploadId: req.params.uploadId,
    chunkIndex: req.body?.chunkIndex,
    hasFile: !!req.files && req.files.length > 0,
    component: 'chunkController',
    function: 'uploadChunk'
  });
  
  let responseSent = false;
  
  // Helper function to ensure we only send one response
  const sendResponse = (statusCode, data) => {
    if (!responseSent) {
      responseSent = true;
      logger.debug('Sending response', {
        statusCode,
        uploadId: req.params.uploadId,
        chunkIndex: req.body?.chunkIndex,
        component: 'chunkController',
        function: 'uploadChunk'
      });
      res.status(statusCode).json(data);
    }
  };
  
  try {
    const { uploadId } = req.params;
    const chunkIndex = parseInt(req.body.chunkIndex);
    const totalChunks = parseInt(req.body.totalChunks);
    
    // Validate required fields - multer stores files in req.files array
    if (!req.files || req.files.length === 0 || chunkIndex === null || totalChunks === null) {
      logger.warn('Missing required fields in chunk upload request', {
        uploadId,
        hasFiles: !!req.files && req.files.length > 0,
        chunkIndex,
        totalChunks,
        component: 'chunkController',
        function: 'uploadChunk'
      });
      return sendResponse(400, { error: 'Missing required fields' });
    }
    
    // Find the chunk file (multer stores files in an array)
    const chunk = req.files.find(file => file.fieldname === 'chunk');
    if (!chunk) {
      logger.warn('Missing chunk file in request', {
        uploadId,
        chunkIndex,
        fileFields: req.files.map(f => f.fieldname),
        component: 'chunkController',
        function: 'uploadChunk'
      });
      return sendResponse(400, { error: 'Missing chunk file' });
    }
    
    // Find upload record with timeout protection
    let result;
    try {
      logger.debug('Looking up upload record', {
        uploadId,
        component: 'chunkController',
        function: 'uploadChunk'
      });
      result = await executeDynamoDBWithTimeout(new GetCommand({
        TableName: TABLE_NAME,
        Key: { uploadId }
      }), 8000);
      logger.debug('DynamoDB lookup completed', {
        uploadId,
        component: 'chunkController',
        function: 'uploadChunk'
      });
    } catch (dynamoError) {
      logger.error('DynamoDB GetCommand failed', {
        uploadId,
        chunkIndex,
        error: dynamoError.message,
        stack: dynamoError.stack,
        isTimeout: dynamoError.message.includes('timeout'),
        component: 'chunkController',
        function: 'uploadChunk'
      });
      
      if (dynamoError.message.includes('timeout')) {
        return sendResponse(504, {
          error: 'Database timeout - please try again',
          uploadId,
          chunkIndex
        });
      }
      
      return sendResponse(500, {
        error: 'Database error occurred',
        uploadId,
        chunkIndex
      });
    }
    
    if (!result.Item) {
      logger.warn('Upload record not found', {
        uploadId,
        chunkIndex,
        component: 'chunkController',
        function: 'uploadChunk'
      });
      return sendResponse(404, {
        error: 'Upload not found - please start a new upload',
        uploadId,
        chunkIndex
      });
    }
    
    const upload = result.Item;
    logger.debug('Upload record found', {
      uploadId,
      status: upload.status,
      component: 'chunkController',
      function: 'uploadChunk'
    });
    
    // Verify chunk index is valid
    if (chunkIndex < 0 || chunkIndex >= totalChunks) {
      logger.warn('Invalid chunk index', {
        uploadId,
        chunkIndex,
        totalChunks,
        component: 'chunkController',
        function: 'uploadChunk'
      });
      return sendResponse(400, { error: 'Invalid chunk index' });
    }
    
    // Check if chunk was already uploaded
    if (upload.uploadedChunks && upload.uploadedChunks.includes(chunkIndex)) {
      logger.debug('Chunk already uploaded', {
        uploadId,
        chunkIndex,
        component: 'chunkController',
        function: 'uploadChunk'
      });
      return sendResponse(200, {
        chunkIndex,
        status: 'already_uploaded',
        message: 'Chunk already uploaded'
      });
    }
    
    // Update upload status to uploading if it's not already (with safe update)
    if (upload.status !== 'uploading') {
      await safeUpdateDynamoDB(new UpdateCommand({
        TableName: TABLE_NAME,
        Key: { uploadId },
        UpdateExpression: 'SET #status = :status, #updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#status': 'status',
          '#updatedAt': 'updatedAt'
        },
        ExpressionAttributeValues: {
          ':status': 'uploading',
          ':updatedAt': new Date().toISOString()
        }
      }), 'status update to uploading');
    }
    
    // Upload chunk to S3
    const chunkKey = `${upload.s3Key}/chunks/${chunkIndex}`;
    
    const params = {
      Bucket: BUCKET_NAME,
      Key: chunkKey,
      Body: chunk.buffer,
      ContentType: chunk.mimetype
    };
    
    try {
      logger.debug('Uploading chunk to S3', {
        uploadId,
        chunkIndex,
        chunkSize: chunk.size,
        component: 'chunkController',
        function: 'uploadChunk'
      });
      await s3.send(new PutObjectCommand(params));
      logger.debug('S3 upload successful for chunk', {
        uploadId,
        chunkIndex,
        component: 'chunkController',
        function: 'uploadChunk'
      });
      
      // Add chunk index to uploaded chunks array (ensure uploadedChunks exists)
      const currentUploadedChunks = upload.uploadedChunks || [];
      const updatedUploadedChunks = [...currentUploadedChunks, chunkIndex];
      updatedUploadedChunks.sort((a, b) => a - b); // Keep sorted
      
      // Update status if all chunks are uploaded
      let newStatus = upload.status;
      if (updatedUploadedChunks.length === totalChunks) {
        newStatus = 'completed';
      }
      
      // Update upload record with safe update
      try {
        await executeDynamoDBWithTimeout(new UpdateCommand({
          TableName: TABLE_NAME,
          Key: { uploadId },
          UpdateExpression: 'SET #uploadedChunks = :uploadedChunks, #status = :status, #updatedAt = :updatedAt',
          ExpressionAttributeNames: {
            '#uploadedChunks': 'uploadedChunks',
            '#status': 'status',
            '#updatedAt': 'updatedAt'
          },
          ExpressionAttributeValues: {
            ':uploadedChunks': updatedUploadedChunks,
            ':status': newStatus,
            ':updatedAt': new Date().toISOString()
          }
        }), 5000);
        
        logger.info('Chunk uploaded successfully', {
          uploadId,
          chunkIndex,
          filename: upload.filename,
          uploadedChunks: updatedUploadedChunks.length,
          totalChunks,
          component: 'chunkController',
          function: 'uploadChunk'
        });
        
        // Calculate progress - ensure it never exceeds 100%
        const uploadedBytes = updatedUploadedChunks.length * (upload.chunkSize || 0);
        let progress = upload.filesize > 0 ? (uploadedBytes / upload.filesize) * 100 : 0;
        
        // Cap progress at 100% to prevent UI showing over 100%
        progress = Math.min(progress, 100);
        
        logger.debug('Sending success response for chunk', {
          uploadId,
          chunkIndex,
          progress,
          component: 'chunkController',
          function: 'uploadChunk'
        });
        return sendResponse(200, {
          chunkIndex,
          uploadedChunks: updatedUploadedChunks,
          progress: Math.round(progress * 100) / 100,
          status: newStatus
        });
        
      } catch (updateError) {
        logger.error('Failed to update upload record after S3 success', {
          uploadId,
          chunkIndex,
          error: updateError.message,
          stack: updateError.stack,
          component: 'chunkController',
          function: 'uploadChunk'
        });
        // Even if DB update fails, S3 upload succeeded, so return success but log the issue
        logger.debug('Sending success response despite DB update failure', {
          uploadId,
          chunkIndex,
          component: 'chunkController',
          function: 'uploadChunk'
        });
        return sendResponse(200, {
          chunkIndex,
          status: 'uploaded_but_record_update_failed',
          message: 'Chunk uploaded to S3 but database update failed'
        });
      }
      
    } catch (s3Error) {
      logger.error('S3 upload failed for chunk', {
        uploadId,
        chunkIndex,
        error: s3Error.message,
        stack: s3Error.stack,
        component: 'chunkController',
        function: 'uploadChunk'
      });
      
      // Try to update status to failed (but don't let this failure hang the response)
      await safeUpdateDynamoDB(new UpdateCommand({
        TableName: TABLE_NAME,
        Key: { uploadId },
        UpdateExpression: 'SET #status = :status, #updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#status': 'status',
          '#updatedAt': 'updatedAt'
        },
        ExpressionAttributeValues: {
          ':status': 'failed',
          ':updatedAt': new Date().toISOString()
        }
      }), 'status update to failed after S3 error');
      
      logger.debug('Sending S3 error response for chunk', {
        uploadId,
        chunkIndex,
        component: 'chunkController',
        function: 'uploadChunk'
      });
      return sendResponse(500, {
        error: 'Failed to upload chunk to S3',
        chunkIndex,
        uploadId
      });
    }
  } catch (error) {
    logger.error('Unhandled error in uploadChunk controller', {
      uploadId: req.params.uploadId,
      chunkIndex: req.body?.chunkIndex,
      error: error.message,
      stack: error.stack,
      component: 'chunkController',
      function: 'uploadChunk'
    });
    
    // Ensure we always send a response, even for unexpected errors
    return sendResponse(500, {
      error: 'Failed to upload chunk - unexpected error',
      uploadId: req.params.uploadId || 'unknown',
      chunkIndex: req.body.chunkIndex || 'unknown'
    });
  }
};