
require('dotenv').config();
const { initializeDatabase, healthCheck } = require('../config/db');
const logger = require('../middleware/logger');

async function setupDatabase() {
  try {
    console.log('Starting database setup...');
    
    console.log('Checking environment configuration...');
    const requiredEnvVars = ['AWS_REGION'];
    const missingVars = requiredEnvVars.filter(varName => !process.env[varName]);
    
    if (missingVars.length > 0) {
      console.warn(`Missing environment variables: ${missingVars.join(', ')}`);
      console.log('Using default values where possible...');
    }
    
    console.log(`AWS Region: ${process.env.AWS_REGION || 'eu-central-1'}`);
    
    console.log('Initializing database connection...');
    const dbConfig = await initializeDatabase();
    
    console.log(`Database initialized successfully`);
    console.log(`Table Name: ${dbConfig.TABLE_NAME}`);
    
    console.log('Performing health check...');
    const health = await healthCheck();
    
    if (health.status === 'healthy') {
      console.log('Database health check passed');
      console.log(`tatus: ${health.message}`);
    } else {
      console.error('Database health check failed');
      console.error(`Error: ${health.message}`);
      process.exit(1);
    }
    
    console.log('Database Setup Complete!');
    console.log('═'.repeat(50));
    console.log(`Table Name: ${dbConfig.TABLE_NAME}`);
    console.log(`Region: ${process.env.AWS_REGION || 'eu-central-1'}`);
    console.log('Primary Key: uploadId (String)');
    console.log('TTL Attribute: ttl (enabled)');
    console.log('Billing Mode: PAY_PER_REQUEST');
    console.log('═'.repeat(50));
    
    console.log('\n🎉 Database setup completed successfully!');
    console.log('You can now start the application server.');
    
  } catch (error) {
    console.error('Database setup failed:');
    console.error(error.message);
    
    if (error.code === 'CredentialsError') {
      console.error('\n💡 Tip: Make sure your AWS credentials are configured:');
      console.error('   - Set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY environment variables');
      console.error('   - Or configure AWS CLI with: aws configure');
      console.error('   - Or use IAM roles if running on AWS');
    }
    
    if (error.code === 'NetworkingError') {
      console.error('\n Check your internet connection and AWS region settings');
    }
    
    process.exit(1);
  }
}


async function cleanupDatabase() {
  try {
    console.log('🧹 Starting database cleanup...');
    
    const { client, TABLE_NAME } = require('../config/dynamodb');
    const { DeleteTableCommand, DescribeTableCommand } = require('@aws-sdk/client-dynamodb');
    
    try {
      await client.send(new DescribeTableCommand({ TableName: TABLE_NAME }));
      console.log(`Found table: ${TABLE_NAME}`);
    } catch (error) {
      if (error.name === 'ResourceNotFoundException') {
        console.log('Table does not exist, nothing to cleanup');
        return;
      }
      throw error;
    }
    
    console.log(`🗑️  Deleting table: ${TABLE_NAME}`);
    await client.send(new DeleteTableCommand({ TableName: TABLE_NAME }));
    
    console.log('⏳ Waiting for table deletion...');
    await new Promise(resolve => setTimeout(resolve, 5000));
    
    console.log('✅ Database cleanup completed');
    
  } catch (error) {
    console.error('❌ Database cleanup failed:');
    console.error(error.message);
    process.exit(1);
  }
}


function showHelp() {
  console.log('Database Setup Script');
  console.log('═'.repeat(30));
  console.log('Usage: node setup-db.js [command]');
  console.log('');
  console.log('Commands:');
  console.log('  setup    Setup database tables (default)');
  console.log('  cleanup  Delete database tables');
  console.log('  help     Show this help message');
  console.log('');
  console.log('Environment Variables:');
  console.log('  AWS_REGION              AWS region (default: eu-central-1)');
  console.log('  AWS_ACCESS_KEY_ID       AWS access key');
  console.log('  AWS_SECRET_ACCESS_KEY   AWS secret key');
  console.log('');
  console.log('Examples:');
  console.log('  npm run setup-db');
  console.log('  node scripts/setup-db.js setup');
  console.log('  node scripts/setup-db.js cleanup');
}

async function main() {
  const command = process.argv[2] || 'setup';
  
  switch (command.toLowerCase()) {
    case 'setup':
      await setupDatabase();
      break;
    case 'cleanup':
      await cleanupDatabase();
      break;
    case 'help':
    case '--help':
    case '-h':
      showHelp();
      break;
    default:
      console.error(`❌ Unknown command: ${command}`);
      console.log('Use "help" to see available commands');
      process.exit(1);
  }
}

process.on('unhandledRejection', (reason, promise) => {
  console.error('❌ Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

process.on('uncaughtException', (error) => {
  console.error('❌ Uncaught Exception:', error);
  process.exit(1);
});

if (require.main === module) {
  main();
}

module.exports = {
  setupDatabase,
  cleanupDatabase,
  showHelp
};