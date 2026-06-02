const axios = require('axios');
const { pool } = require('../db');

const NODE_ID = process.env.NODE_ID || 'node-a';
let inboundReplicationPaused = false;

function setInboundPaused(paused) {
  inboundReplicationPaused = Boolean(paused);
  return getPauseState();
}

function isInboundPaused() {
  return inboundReplicationPaused;
}

function getPauseState() {
  return {
    node_id: NODE_ID,
    replication_paused: inboundReplicationPaused,
  };
}

function getPeerNodes() {
  const allNodes = {
    'node-a': process.env.NODE_A_URL || 'http://node-a:3001',
    'node-b': process.env.NODE_B_URL || 'http://node-b:3001',
    'node-c': process.env.NODE_C_URL || 'http://node-c:3001',
  };
  // Return peers (all nodes except self)
  return Object.entries(allNodes)
    .filter(([id]) => id !== NODE_ID)
    .map(([id, url]) => ({ id, url }));
}

async function replicateToNode(peer, payload) {
  try {
    await axios.post(`${peer.url}/internal/replicate`, payload, { timeout: 3000 });
    return { success: true, paused: false };
  } catch (err) {
    console.error('[Replication] Failed to send', {
      peer_id: peer.id,
      peer_url: peer.url,
      code: err.code,
      status: err.response?.status,
      response: err.response?.data,
      message: err.message,
    });
    return {
      success: false,
      paused: Boolean(err.response?.data?.replication_paused),
    };
  }
}

async function replicateVersion(versionData) {
  const peers = getPeerNodes();
  const client = await pool.connect();
  try {
    for (const peer of peers) {
      const result = await replicateToNode(peer, versionData);
      if (!result.success) {
        // Queue for retry
        await client.query(`
          INSERT INTO replication_queue (target_node, operation_id, payload, status)
          VALUES ($1, $2, $3, 'PENDING')
          ON CONFLICT DO NOTHING
        `, [peer.id, versionData.operation_id, JSON.stringify(versionData)]);
        console.log(`[Replication] Queued for ${peer.id}: ${versionData.operation_id}`);
      } else {
        console.log(`[Replication] Sent to ${peer.id}: ${versionData.operation_id}`);
      }
    }
  } finally {
    client.release();
  }
}

async function retryPending() {
  const peers = getPeerNodes();
  const peerMap = Object.fromEntries(peers.map(p => [p.id, p]));

  const result = await pool.query(`
    SELECT * FROM replication_queue
    WHERE status = 'PENDING'
    ORDER BY created_at ASC
  `);

  let retried = 0;
  let succeeded = 0;

  for (const task of result.rows) {
    retried++;
    const peer = peerMap[task.target_node];
    if (!peer) continue;

    const result = await replicateToNode(peer, task.payload);

    if (result.success) {
      succeeded++;
      await pool.query(`
        UPDATE replication_queue SET status = 'SENT', last_attempted_at = NOW()
        WHERE id = $1
      `, [task.id]);
      console.log(`[Retry] Success: ${task.operation_id} -> ${task.target_node}`);
    } else if (result.paused) {
      await pool.query(`
        UPDATE replication_queue SET last_attempted_at = NOW()
        WHERE id = $1
      `, [task.id]);
      console.log(`[Retry] Still paused: ${task.operation_id} -> ${task.target_node}`);
    } else {
      await pool.query(`
        UPDATE replication_queue
        SET attempts = attempts + 1, last_attempted_at = NOW(), status = CASE WHEN attempts >= 5 THEN 'FAILED' ELSE 'PENDING' END
        WHERE id = $1
      `, [task.id]);
    }
  }

  return { retried, succeeded };
}

async function getQueue() {
  const result = await pool.query(`
    SELECT * FROM replication_queue ORDER BY created_at DESC LIMIT 100
  `);
  return result.rows;
}

async function getStatus() {
  const result = await pool.query(`
    SELECT status, COUNT(*) as count
    FROM replication_queue
    GROUP BY status
  `);
  const counts = { PENDING: 0, SENT: 0, FAILED: 0 };
  result.rows.forEach(r => { counts[r.status] = parseInt(r.count); });
  return counts;
}

module.exports = {
  replicateVersion,
  retryPending,
  getQueue,
  getStatus,
  getPeerNodes,
  setInboundPaused,
  isInboundPaused,
  getPauseState,
};
