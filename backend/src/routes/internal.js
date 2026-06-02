const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const lamportSvc = require('../services/lamport');
const replication = require('../services/replication');
const { detectConflicts, lastWriteWins, logConflict } = require('../services/conflict');

const NODE_ID = process.env.NODE_ID || 'node-a';

// POST /internal/replicate
router.post('/replicate', async (req, res) => {
  const {
    document_id,
    document_title,
    version_number,
    lamport_time,
    storage_type,
    full_snapshot,
    delta_patch,
    base_version,
    origin_node,
    operation_id,
    wall_clock_time,
  } = req.body;

  if (!operation_id || !document_id) {
    return res.status(400).json({ error: 'operation_id and document_id required' });
  }

  if (replication.isInboundPaused()) {
    return res.status(423).json({
      error: 'Replication delivery is paused on this node',
      node_id: NODE_ID,
      replication_paused: true,
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Idempotency: check if operation already received
    const existing = await client.query(
      'SELECT id FROM document_versions WHERE operation_id = $1', [operation_id]
    );
    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.json({ status: 'duplicate', message: 'Already applied' });
    }

    // Update Lamport clock
    const newLamport = await lamportSvc.update(client, lamport_time);

    // Ensure document exists
    const docExists = await client.query('SELECT id, current_version FROM documents WHERE id = $1', [document_id]);
    let storedVersionNumber = version_number;
    let hasConflict = false;
    let incomingWinsConflict = false;

    if (docExists.rows.length === 0) {
      // Create document on this node
      await client.query(`
        INSERT INTO documents (id, title, current_version)
        VALUES ($1, $2, $3)
      `, [document_id, document_title || 'Replicated Document', version_number]);
    } else {
      const localDoc = docExists.rows[0];
      const versionSlot = await client.query(`
        SELECT id FROM document_versions
        WHERE document_id = $1 AND version_number = $2 AND operation_id != $3
      `, [document_id, version_number, operation_id]);

      if (versionSlot.rows.length > 0) {
        const maxVersion = await client.query(
          'SELECT MAX(version_number) as max_version FROM document_versions WHERE document_id = $1',
          [document_id]
        );
        storedVersionNumber = Number(maxVersion.rows[0].max_version || localDoc.current_version) + 1;
        console.log(`[Replicate] Version slot v${version_number} occupied on ${NODE_ID}; storing incoming op ${operation_id} as v${storedVersionNumber}`);
      }

      // Conflict detection: if this is a DELTA and we have a conflicting DELTA
      if (storage_type === 'DELTA' && delta_patch) {
        // Look for any local DELTA versions with the same base_version from a different origin
        const conflictCandidates = await client.query(`
          SELECT * FROM document_versions
          WHERE document_id = $1
            AND base_version = $2
            AND origin_node != $3
            AND storage_type = 'DELTA'
        `, [document_id, base_version, origin_node]);

        for (const localVer of conflictCandidates.rows) {
          const conflictPaths = detectConflicts(
            { storage_type: 'DELTA', delta_patch: localVer.delta_patch },
            { storage_type: 'DELTA', delta_patch: delta_patch }
          );

          if (conflictPaths.length > 0) {
            hasConflict = true;
            for (const path of conflictPaths) {
              // Get conflicting values
              const localPatch = Array.isArray(localVer.delta_patch) ? localVer.delta_patch : localVer.delta_patch;
              const remotePatch = Array.isArray(delta_patch) ? delta_patch : delta_patch;

              const localOp = {
                operation_id: localVer.operation_id,
                lamport_time: localVer.lamport_time,
                value: (localPatch || []).find(op => op.path === path)?.value,
              };
              const remoteOp = {
                operation_id: operation_id,
                lamport_time: lamport_time,
                value: (remotePatch || []).find(op => op.path === path)?.value,
              };

              const winner = lastWriteWins(localOp, remoteOp);
              if (winner === 'remote') incomingWinsConflict = true;
              await logConflict(client, {
                documentId: document_id,
                conflictPath: path,
                localOp,
                remoteOp,
                winner,
              });
            }
          }
        }
      }

      // Update current version if this is newer, or if LWW chose the incoming conflicting update.
      if ((!hasConflict && storedVersionNumber > localDoc.current_version) || incomingWinsConflict) {
        await client.query(
          'UPDATE documents SET current_version = $1, updated_at = NOW() WHERE id = $2',
          [storedVersionNumber, document_id]
        );
      }
    }

    // Insert the version
    const clockTime = wall_clock_time || new Date().toISOString();
    await client.query(`
      INSERT INTO document_versions
        (document_id, version_number, lamport_time, wall_clock_time, storage_type,
         full_snapshot, delta_patch, base_version, origin_node, operation_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    `, [
      document_id,
      storedVersionNumber,
      newLamport,
      clockTime,
      storage_type,
      full_snapshot ? JSON.stringify(full_snapshot) : null,
      delta_patch ? JSON.stringify(delta_patch) : null,
      base_version,
      origin_node,
      operation_id,
    ]);

    await client.query('COMMIT');
    res.json({ status: 'accepted', lamport_time: newLamport });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Replicate]', err.message);
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

module.exports = router;
