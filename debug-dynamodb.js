require('dotenv').config();
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, ScanCommand } = require('@aws-sdk/lib-dynamodb');

const client = new DynamoDBClient({
  region: process.env.AWS_REGION || 'eu-central-1'
});

const docClient = DynamoDBDocumentClient.from(client);
const TABLE_NAME = 'tiiny-db';

async function scanTable() {
  try {
    console.log('Scanning DynamoDB table:', TABLE_NAME);
    
    const result = await docClient.send(new ScanCommand({
      TableName: TABLE_NAME,
      Limit: 10
    }));
    
    console.log('Items found:', result.Count);
    console.log('Items:', JSON.stringify(result.Items, null, 2));
    
  } catch (error) {
    console.error('Error scanning table:', error.message);
  }
}

scanTable();