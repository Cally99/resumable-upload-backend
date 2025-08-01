require('dotenv').config();
const { DynamoDBClient, DescribeTableCommand } = require('@aws-sdk/client-dynamodb');

const client = new DynamoDBClient({
  region: process.env.AWS_REGION || 'eu-central-1'
});

const TABLE_NAME = 'tiiny-db';

async function describeTable() {
  try {
    console.log('Describing DynamoDB table:', TABLE_NAME);
    
    const result = await client.send(new DescribeTableCommand({
      TableName: TABLE_NAME
    }));
    
    console.log('Table description:');
    console.log('- Table Name:', result.Table.TableName);
    console.log('- Key Schema:', JSON.stringify(result.Table.KeySchema, null, 2));
    console.log('- Attribute Definitions:', JSON.stringify(result.Table.AttributeDefinitions, null, 2));
    console.log('- Global Secondary Indexes:', JSON.stringify(result.Table.GlobalSecondaryIndexes, null, 2));
    console.log('- Local Secondary Indexes:', JSON.stringify(result.Table.LocalSecondaryIndexes, null, 2));
    console.log('- TTL:', JSON.stringify(result.Table.TimeToLiveDescription, null, 2));
    
  } catch (error) {
    console.error('Error describing table:', error.message);
  }
}

describeTable();