const dotenv = require('dotenv');
dotenv.config();

const express = require('express');
const cors = require('cors');
const multer = require('multer');
const { initializeDatabase } = require('./config/db');
const uploadRoutes = require('./routes/upload');
const logger = require('./middleware/logger');
const errorHandler = require('./middleware/errorHandler');

const app = express();

// Initialize Database
let database;
initializeDatabase()
  .then(db => {
    database = db;
    logger.info('Database initialized successfully', {
      component: 'server',
      function: 'initializeDatabase'
    });
  })
  .catch(error => {
    logger.error('Failed to initialize database', {
      error: error.message,
      stack: error.stack,
      component: 'server',
      function: 'initializeDatabase'
    });
    process.exit(1);
  });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB limit per chunk
  }
});

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

app.use((req, res, next) => {
  logger.debug('Incoming request', {
    method: req.method,
    url: req.url,
    fullPath: `${req.protocol}://${req.get('host')}${req.originalUrl}`,
    userAgent: req.get('User-Agent'),
    component: 'server',
    function: 'requestLogger'
  });
  next();
});

app.use(logger.requestMiddleware);

app.use(upload.any());

app.use('/api/uploads', uploadRoutes);

app.get('/', (req, res) => {
  res.send('Resumable File Upload API');
});

app.use(errorHandler);

const PORT = process.env.PORT || 4000;


app.listen(PORT, () => {
  logger.info('Server started', {
    port: PORT,
    environment: process.env.NODE_ENV || 'development',
    component: 'server',
    function: 'startServer'
  });
});

module.exports = app;