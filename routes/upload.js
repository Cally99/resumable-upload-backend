const express = require('express');
const router = express.Router();
const uploadController = require('../controllers/uploadController');
const chunkController = require('../controllers/chunkController');

// Upload management routes
router.post('/initiate', uploadController.initiateUpload);
router.get('/:uploadId/status', uploadController.getStatus);
router.post('/:uploadId/pause', (req, res) => {
  req.body.status = 'paused';
  uploadController.updateStatus(req, res);
});
router.post('/:uploadId/resume', (req, res) => {
  req.body.status = 'uploading';
  uploadController.updateStatus(req, res);
});
router.post('/:uploadId/complete', uploadController.completeUpload);
router.delete('/:uploadId', uploadController.cancelUpload);

// Chunk upload route
router.post('/:uploadId/chunk', (req, res, next) => {
  console.log('🛣️ ROUTE HANDLER: POST /:uploadId/chunk called');
  console.log('🛣️ Route params:', req.params);
  console.log('🛣️ About to call chunkController.uploadChunk');
  chunkController.uploadChunk(req, res, next);
});

module.exports = router;