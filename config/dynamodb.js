const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient } = require('@aws-sdk/lib-dynamodb');
const { DescribeTableCommand, CreateTableCommand } = require('@aws-sdk/client-dynamodb');
const logger = require('../middleware/logger');

const client = new DynamoDBClient({
  region: process.env.AWS_REGION || 'eu-central-1'
});

const docClient = DynamoDBDocumentClient.from(client);

// Table name
const TABLE_NAME = 'tiiny-db';

// Function to create the table if it doesn't exist
const createTableIfNotExists = async () => {
  try {
    // Check if table exists
    await client.send(new DescribeTableCommand({ TableName: TABLE_NAME }));
    logger.info(`DynamoDB table ${TABLE_NAME} already exists`);
  } catch (error) {
    // Table doesn't exist, create it
    if (error.name === 'ResourceNotFoundException') {
      logger.info(`Creating DynamoDB table ${TABLE_NAME}`);
      
      await client.send(new CreateTableCommand({
        TableName: TABLE_NAME,
        KeySchema: [
          {
            AttributeName: 'uploadId',
            KeyType: 'HASH'
          }
        ],
        AttributeDefinitions: [
          {
            AttributeName: 'uploadId',
            AttributeType: 'S'
          }
        ],
        BillingMode: 'PAY_PER_REQUEST',
        TimeToLiveSpecification: {
          AttributeName: 'ttl',
          Enabled: true
        }
      }));
      
      logger.info(`Waiting for table ${TABLE_NAME} to be created...`);
      
      await new Promise(resolve => setTimeout(resolve, 5000));
      
      logger.info(`DynamoDB table ${TABLE_NAME} created successfully`);
    } else {
      logger.error(`Error checking/creating table: ${error.message}`);
      throw error;
    }
  }
};

// Initialize DynamoDB
const initDynamoDB = async () => {
  try {
    await createTableIfNotExists();
    return { client, docClient, TABLE_NAME };
  } catch (error) {
    logger.error(`Failed to initialize DynamoDB: ${error.message}`);
    throw error;
  }
};

module.exports = { client, docClient, TABLE_NAME, initDynamoDB };