const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const jsonpatch = require('fast-json-patch');
const { pool } = require('../db');
const lamportSvc = require('../services/lamport');
const replication = require('../services/replication');
const versioning = require('../services/versioning');
const conflict = require('../services/conflict');

const NODE_ID = process.env.NODE_ID || 'node-a';

// POST /documents - Create new document
router.post('/', async (req, res) => {
  const { title, content } = req.body;
  if (!title || !content) return res.status(400).json({ error: 'title and content required' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const docId = uuidv4();
    const operationId = uuidv4();
    const lamportTime = await lamportSvc.tick(client);

    // Create document
    await client.query(`
      INSERT INTO documents (id, title, current_version) VALUES ($1, $2, 1)
    `, [docId, title]);

    // v1 is always FULL
    await client.query(`
      INSERT INTO document_versions
        (document_id, version_number, lamport_time, storage_type, full_snapshot, origin_node, operation_id)
      VALUES ($1, 1, $2, 'FULL', $3, $4, $5)
    `, [docId, lamportTime, JSON.stringify(content), NODE_ID, operationId]);

    await client.query('COMMIT');

    const versionData = {
      document_id: docId,
      document_title: title,
      version_number: 1,
      lamport_time: lamportTime,
      storage_type: 'FULL',
      full_snapshot: content,
      delta_patch: null,
      base_version: null,
      origin_node: NODE_ID,
      operation_id: operationId,
    };

    // Replicate asynchronously
    replication.replicateVersion(versionData).catch(console.error);

    res.status(201).json({
      id: docId,
      title,
      version: 1,
      lamport_time: lamportTime,
      operation_id: operationId,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// POST /documents/:id/edit - Apply JSON Patch
router.post('/:id/edit', async (req, res) => {
  const { id } = req.params;
  const { patch, description } = req.body;
  if (!patch || !Array.isArray(patch)) return res.status(400).json({ error: 'patch array required' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Lock document row
    const docResult = await client.query('SELECT * FROM documents WHERE id = $1 FOR UPDATE', [id]);
    if (docResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Document not found' });
    }

    const doc = docResult.rows[0];
    const newVersion = doc.current_version + 1;
    const operationId = uuidv4();
    const lamportTime = await lamportSvc.tick(client);
    const storageType = versioning.determineStorageType(newVersion);

    // Reconstruct current document
    const currentDoc = await versioning.reconstructAtVersion(client, id, doc.current_version);

    let versionPayload = {};

    if (storageType === 'FULL') {
      // Apply patch and store full snapshot
      const patched = jsonpatch.applyPatch(jsonpatch.deepClone(currentDoc), patch);
      versionPayload = {
        storage_type: 'FULL',
        full_snapshot: patched.newDocument,
        delta_patch: null,
        base_version: null,
      };
    } else {
      // Store as DELTA
      versionPayload = {
        storage_type: 'DELTA',
        full_snapshot: null,
        delta_patch: patch,
        base_version: doc.current_version,
      };
    }

    await client.query(`
      INSERT INTO document_versions
        (document_id, version_number, lamport_time, storage_type, full_snapshot, delta_patch, base_version, origin_node, operation_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    `, [
      id, newVersion, lamportTime,
      versionPayload.storage_type,
      versionPayload.full_snapshot ? JSON.stringify(versionPayload.full_snapshot) : null,
      versionPayload.delta_patch ? JSON.stringify(versionPayload.delta_patch) : null,
      versionPayload.base_version,
      NODE_ID, operationId,
    ]);

    await client.query('UPDATE documents SET current_version = $1, updated_at = NOW() WHERE id = $2', [newVersion, id]);
    await client.query('COMMIT');

    const replicationData = {
      document_id: id,
      document_title: doc.title,
      version_number: newVersion,
      lamport_time: lamportTime,
      ...versionPayload,
      origin_node: NODE_ID,
      operation_id: operationId,
    };

    replication.replicateVersion(replicationData).catch(console.error);

    res.json({
      document_id: id,
      version: newVersion,
      storage_type: versionPayload.storage_type,
      lamport_time: lamportTime,
      operation_id: operationId,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// GET /documents/:id/latest
router.get('/:id/latest', async (req, res) => {
  const { id } = req.params;
  const client = await pool.connect();
  try {
    const docResult = await client.query('SELECT * FROM documents WHERE id = $1', [id]);
    if (docResult.rows.length === 0) return res.status(404).json({ error: 'Not found' });

    const doc = docResult.rows[0];
    const content = await versioning.reconstructAtVersion(client, id, doc.current_version);
    res.json({ ...doc, content });
  } finally {
    client.release();
  }
});

// GET /documents/:id/versions
router.get('/:id/versions', async (req, res) => {
  const { id } = req.params;
  const result = await pool.query(`
    SELECT id, document_id, version_number, lamport_time, wall_clock_time,
           storage_type, base_version, origin_node, operation_id, created_at,
           delta_patch,
           CASE WHEN storage_type = 'FULL' THEN full_snapshot ELSE NULL END as full_snapshot
    FROM document_versions
    WHERE document_id = $1
    ORDER BY version_number ASC
  `, [id]);
  res.json(result.rows);
});

// GET /documents/:id/at?time=<ISO>
router.get('/:id/at', async (req, res) => {
  const { id } = req.params;
  const { time } = req.query;
  if (!time) return res.status(400).json({ error: 'time query param required' });

  try {
    const result = await versioning.reconstructAtTime(id, time);
    if (!result) return res.status(404).json({ error: 'No version found at that time' });
    res.json({ document_id: id, target_time: time, content: result.reconstructedDocument });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /documents/:id/reconstruction-plan?time=<ISO>
router.get('/:id/reconstruction-plan', async (req, res) => {
  const { id } = req.params;
  const { time } = req.query;
  if (!time) return res.status(400).json({ error: 'time query param required' });

  try {
    const result = await versioning.reconstructAtTime(id, time);
    if (!result) return res.status(404).json({ error: 'No version found at that time' });
    res.json({
      document_id: id,
      target_time: time,
      reconstructed_document: result.reconstructedDocument,
      nearest_snapshot: result.nearestSnapshot,
      applied_deltas: result.appliedDeltas,
      skipped_deltas: result.skippedDeltas,
      skipped_versions: result.skippedVersions,
      reconstruction_cost: result.reconstructionCost,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /documents/:id/storage-analysis
router.get('/:id/storage-analysis', async (req, res) => {
  const { id } = req.params;
  try {
    const analysis = await versioning.getStorageAnalysis(id);
    if (!analysis) return res.status(404).json({ error: 'No versions found' });
    res.json(analysis);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /documents - List all documents
router.get('/', async (req, res) => {
  const result = await pool.query('SELECT * FROM documents ORDER BY created_at DESC');
  res.json(result.rows);
});

module.exports = router;
