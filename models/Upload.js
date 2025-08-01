const { docClient, TABLE_NAME } = require('../config/dynamodb');
const { PutCommand, GetCommand, UpdateCommand, DeleteCommand, ScanCommand } = require('@aws-sdk/lib-dynamodb');
const crypto = require('crypto');
const logger = require('../middleware/logger');

class Upload {
  constructor(data = {}) {
    this.uploadId = data.uploadId || this.generateUploadId();
    this.filename = data.filename;
    this.filetype = data.filetype;
    this.filesize = data.filesize;
    this.chunkSize = data.chunkSize || 5242880; // 5MB default
    this.totalChunks = data.totalChunks || Math.ceil(this.filesize / this.chunkSize);
    this.uploadedChunks = data.uploadedChunks || [];
    this.status = data.status || 'pending';
    this.s3Key = data.s3Key || `uploads/${this.uploadId}/${this.filename}`;
    this.createdAt = data.createdAt || new Date().toISOString();
    this.updatedAt = data.updatedAt || new Date().toISOString();
    this.ttl = data.ttl || Math.floor(Date.now() / 1000) + (24 * 60 * 60); // 24 hours TTL
  }

  generateUploadId() {
    return 'upload_' + crypto.randomBytes(12).toString('hex');
  }

  validate() {
    const errors = [];
    
    if (!this.filename) errors.push('Filename is required');
    if (!this.filetype) errors.push('File type is required');
    if (!this.filesize || this.filesize <= 0) errors.push('Valid file size is required');
    
    return {
      isValid: errors.length === 0,
      errors
    };
  }

  toItem() {
    return {
      uploadId: this.uploadId,
      filename: this.filename,
      filetype: this.filetype,
      filesize: this.filesize,
      chunkSize: this.chunkSize,
      totalChunks: this.totalChunks,
      uploadedChunks: this.uploadedChunks,
      status: this.status,
      s3Key: this.s3Key,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      ttl: this.ttl
    };
  }

  static fromItem(item) {
    return new Upload(item);
  }

  async save() {
    try {
      const validation = this.validate();
      if (!validation.isValid) {
        throw new Error(`Validation failed: ${validation.errors.join(', ')}`);
      }

      this.updatedAt = new Date().toISOString();
      
      await docClient.send(new PutCommand({
        TableName: TABLE_NAME,
        Item: this.toItem()
      }));

      logger.info(`Upload saved: ${this.uploadId} - ${this.filename}`);
      return this;
    } catch (error) {
      logger.error(`Error saving upload: ${error.message}`);
      throw error;
    }
  }

  static async findById(uploadId) {
    try {
      const result = await docClient.send(new GetCommand({
        TableName: TABLE_NAME,
        Key: { uploadId }
      }));

      if (!result.Item) {
        return null;
      }

      return Upload.fromItem(result.Item);
    } catch (error) {
      logger.error(`Error finding upload by ID: ${error.message}`);
      throw error;
    }
  }

  async updateStatus(status) {
    try {
      const validStatuses = ['pending', 'uploading', 'paused', 'completed', 'failed', 'canceled'];
      if (!validStatuses.includes(status)) {
        throw new Error(`Invalid status: ${status}`);
      }

      this.status = status;
      this.updatedAt = new Date().toISOString();

      await docClient.send(new UpdateCommand({
        TableName: TABLE_NAME,
        Key: { uploadId: this.uploadId },
        UpdateExpression: 'SET #status = :status, #updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#status': 'status',
          '#updatedAt': 'updatedAt'
        },
        ExpressionAttributeValues: {
          ':status': status,
          ':updatedAt': this.updatedAt
        }
      }));

      logger.info(`Upload status updated: ${this.uploadId} - ${status}`);
      return this;
    } catch (error) {
      logger.error(`Error updating upload status: ${error.message}`);
      throw error;
    }
  }

  async addUploadedChunk(chunkIndex) {
    try {
      if (this.uploadedChunks.includes(chunkIndex)) {
        return this;
      }

      this.uploadedChunks.push(chunkIndex);
      this.uploadedChunks.sort((a, b) => a - b);
      this.updatedAt = new Date().toISOString();

      if (this.uploadedChunks.length === this.totalChunks) {
        this.status = 'completed';
      }

      await docClient.send(new UpdateCommand({
        TableName: TABLE_NAME,
        Key: { uploadId: this.uploadId },
        UpdateExpression: 'SET #uploadedChunks = :uploadedChunks, #status = :status, #updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#uploadedChunks': 'uploadedChunks',
          '#status': 'status',
          '#updatedAt': 'updatedAt'
        },
        ExpressionAttributeValues: {
          ':uploadedChunks': this.uploadedChunks,
          ':status': this.status,
          ':updatedAt': this.updatedAt
        }
      }));

      logger.info(`Chunk added to upload: ${this.uploadId} - chunk ${chunkIndex}`);
      return this;
    } catch (error) {
      logger.error(`Error adding uploaded chunk: ${error.message}`);
      throw error;
    }
  }

  getProgress() {
    if (this.totalChunks === 0) return 0;
    const uploadedBytes = this.uploadedChunks.length * this.chunkSize;
    return Math.round((uploadedBytes / this.filesize) * 10000) / 100; // Round to 2 decimal places
  }

  getUploadedBytes() {
    return this.uploadedChunks.length * this.chunkSize;
  }

  isComplete() {
    return this.uploadedChunks.length === this.totalChunks;
  }

  getMissingChunks() {
    const allChunks = Array.from({ length: this.totalChunks }, (_, i) => i);
    return allChunks.filter(chunk => !this.uploadedChunks.includes(chunk));
  }

  /**
   * Delete upload from database
   */
  async delete() {
    try {
      await docClient.send(new DeleteCommand({
        TableName: TABLE_NAME,
        Key: { uploadId: this.uploadId }
      }));

      logger.info(`Upload deleted: ${this.uploadId}`);
      return true;
    } catch (error) {
      logger.error(`Error deleting upload: ${error.message}`);
      throw error;
    }
  }

  /**
   * Find all uploads (with optional status filter)
   */
  static async findAll(status = null) {
    try {
      let params = {
        TableName: TABLE_NAME
      };

      if (status) {
        params.FilterExpression = '#status = :status';
        params.ExpressionAttributeNames = { '#status': 'status' };
        params.ExpressionAttributeValues = { ':status': status };
      }

      const result = await docClient.send(new ScanCommand(params));
      return result.Items.map(item => Upload.fromItem(item));
    } catch (error) {
      logger.error(`Error finding uploads: ${error.message}`);
      throw error;
    }
  }

  /**
   * Clean up expired uploads (for maintenance)
   */
  static async cleanupExpired() {
    try {
      const currentTime = Math.floor(Date.now() / 1000);
      const result = await docClient.send(new ScanCommand({
        TableName: TABLE_NAME,
        FilterExpression: '#ttl < :currentTime',
        ExpressionAttributeNames: { '#ttl': 'ttl' },
        ExpressionAttributeValues: { ':currentTime': currentTime }
      }));

      const deletedCount = result.Items.length;
      
      // Delete expired uploads
      for (const item of result.Items) {
        await docClient.send(new DeleteCommand({
          TableName: TABLE_NAME,
          Key: { uploadId: item.uploadId }
        }));
      }

      logger.info(`Cleaned up ${deletedCount} expired uploads`);
      return deletedCount;
    } catch (error) {
      logger.error(`Error cleaning up expired uploads: ${error.message}`);
      throw error;
    }
  }
}

module.exports = Upload;