require('dotenv').config();
const { DynamoDBClient, DeleteTableCommand, CreateTableCommand, DescribeTableCommand } = require('@aws-sdk/client-dynamodb');

const client = new DynamoDBClient({
  region: process.env.AWS_REGION || 'eu-central-1'
});

const TABLE_NAME = 'tiiny-db';

async function fixTable() {
  try {
    console.log('🗑️  Deleting incorrect table...');
    
    await client.send(new DeleteTableCommand({
      TableName: TABLE_NAME
    }));
    
    console.log('⏳ Waiting for table deletion...');
    await new Promise(resolve => setTimeout(resolve, 10000)); // Wait 10 seconds
    
    console.log('🔧 Creating table with correct schema...');
    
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
    
    console.log('⏳ Waiting for table creation...');
    await new Promise(resolve => setTimeout(resolve, 10000)); // Wait 10 seconds
    
    console.log('✅ Table fixed successfully!');
    
    const result = await client.send(new DescribeTableCommand({
      TableName: TABLE_NAME
    }));
    
    console.log('📋 New table schema:');
    console.log('- Primary Key:', result.Table.KeySchema[0].AttributeName);
    
  } catch (error) {
    console.error('❌ Error fixing table:', error.message);
  }
}

fixTable();