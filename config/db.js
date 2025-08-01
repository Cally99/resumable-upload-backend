const { initDynamoDB } = require('./dynamodb');
const logger = require('../middleware/logger');


let dbInitialized = false;
let dbConfig = null;

const initializeDatabase = async () => {
  try {
    if (dbInitialized) {
      logger.info('Database already initialized');
      return dbConfig;
    }

    logger.info('Initializing database connection...');
    
    dbConfig = await initDynamoDB();
    
    dbInitialized = true;
    logger.info('Database initialized successfully');
    
    return dbConfig;
  } catch (error) {
    logger.error(`Database initialization failed: ${error.message}`);
    throw error;
  }
};

const getDbConfig = () => {
  if (!dbInitialized) {
    throw new Error('Database not initialized. Call initializeDatabase() first.');
  }
  return dbConfig;
};

const isDbInitialized = () => {
  return dbInitialized;
};

const healthCheck = async () => {
  try {
    if (!dbInitialized) {
      return {
        status: 'error',
        message: 'Database not initialized'
      };
    }

    const { client, TABLE_NAME } = dbConfig;
    const { DescribeTableCommand } = require('@aws-sdk/client-dynamodb');
    
    await client.send(new DescribeTableCommand({ TableName: TABLE_NAME }));
    
    return {
      status: 'healthy',
      message: 'Database connection is healthy',
      tableName: TABLE_NAME
    };
  } catch (error) {
    return {
      status: 'error',
      message: `Database health check failed: ${error.message}`
    };
  }
};

const closeDatabase = async () => {
  try {
    if (dbInitialized) {
      dbInitialized = false;
      dbConfig = null;
      logger.info('Database connections closed');
    }
  } catch (error) {
    logger.error(`Error closing database connections: ${error.message}`);
    throw error;
  }
};

const resetDatabase = () => {
  dbInitialized = false;
  dbConfig = null;
  logger.info('Database state reset');
};

module.exports = {
  initializeDatabase,
  getDbConfig,
  isDbInitialized,
  healthCheck,
  closeDatabase,
  resetDatabase
};