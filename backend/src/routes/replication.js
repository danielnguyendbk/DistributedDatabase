const express = require('express');
const router = express.Router();
const replication = require('../services/replication');

// GET /replication/queue
router.get('/queue', async (req, res) => {
  try {
    const queue = await replication.getQueue();
    res.json(queue);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /replication/retry
router.post('/retry', async (req, res) => {
  try {
    const result = await replication.retryPending();
    res.json({ message: 'Retry complete', ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /replication/status
router.get('/status', async (req, res) => {
  try {
    const status = await replication.getStatus();
    res.json({ ...status, ...replication.getPauseState() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /replication/pause
router.get('/pause', (req, res) => {
  res.json(replication.getPauseState());
});

// POST /replication/pause
router.post('/pause', (req, res) => {
  const state = replication.setInboundPaused(req.body?.paused);
  res.json({ message: state.replication_paused ? 'Replication paused' : 'Replication resumed', ...state });
});

module.exports = router;
