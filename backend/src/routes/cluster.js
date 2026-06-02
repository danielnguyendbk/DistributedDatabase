const express = require('express');
const router = express.Router();
const axios = require('axios');
const { pool } = require('../db');
const lamportSvc = require('../services/lamport');
const replication = require('../services/replication');

const NODE_ID = process.env.NODE_ID || 'node-a';

// GET /health
router.get('/health', async (req, res) => {
  try {
    const lamport = await lamportSvc.getCurrent();
    const repStatus = await replication.getStatus();
    const docCount = await pool.query('SELECT COUNT(*) FROM documents');
    const versionCount = await pool.query('SELECT COUNT(*) FROM document_versions');

    res.json({
      status: 'online',
      node_id: NODE_ID,
      lamport_clock: Number(lamport),
      document_count: parseInt(docCount.rows[0].count),
      version_count: parseInt(versionCount.rows[0].count),
      replication: repStatus,
      replication_paused: replication.isInboundPaused(),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({ status: 'error', node_id: NODE_ID, error: err.message });
  }
});

// GET /cluster/status
router.get('/cluster/status', async (req, res) => {
  const peers = replication.getPeerNodes();
  const nodeStatuses = [];

  // Get self status
  try {
    const lamport = await lamportSvc.getCurrent();
    const repStatus = await replication.getStatus();
    const docResult = await pool.query('SELECT MAX(current_version) as max_ver FROM documents');
    nodeStatuses.push({
      node_id: NODE_ID,
      status: 'online',
      lamport_clock: Number(lamport),
      latest_version: docResult.rows[0].max_ver,
      pending_replications: repStatus.PENDING || 0,
      replication_paused: replication.isInboundPaused(),
      url: process.env[`NODE_${NODE_ID.split('-')[1].toUpperCase()}_URL`] || 'self',
    });
  } catch (err) {
    nodeStatuses.push({ node_id: NODE_ID, status: 'error', error: err.message });
  }

  // Get peer statuses
  for (const peer of peers) {
    try {
      const response = await axios.get(`${peer.url}/health`, { timeout: 2000 });
      nodeStatuses.push({
        node_id: peer.id,
        status: 'online',
        lamport_clock: response.data.lamport_clock,
        latest_version: null, // would need per-doc tracking
        pending_replications: response.data.replication?.PENDING || 0,
        replication_paused: Boolean(response.data.replication_paused),
        url: peer.url,
        document_count: response.data.document_count,
        version_count: response.data.version_count,
      });
    } catch (err) {
      nodeStatuses.push({
        node_id: peer.id,
        status: 'offline',
        url: peer.url,
        error: 'Connection refused',
      });
    }
  }

  res.json({
    cluster_size: nodeStatuses.length,
    nodes: nodeStatuses,
    timestamp: new Date().toISOString(),
  });
});

module.exports = router;
