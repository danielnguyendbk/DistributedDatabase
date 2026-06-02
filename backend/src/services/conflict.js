const { pool } = require('../db');

/**
 * Extract all JSON paths modified by a patch array.
 */
function extractPaths(patch) {
  if (!Array.isArray(patch)) return [];
  return patch.map(op => op.path).filter(Boolean);
}

/**
 * Check if two sets of paths have any overlap (same-path conflict).
 */
function pathsOverlap(paths1, paths2) {
  return paths1.some(p => paths2.includes(p));
}

/**
 * Detect conflicts between local and incoming version.
 * Returns list of conflicting paths, or empty array.
 */
function detectConflicts(localVersion, remoteVersion) {
  // Only delta-delta conflicts are meaningful
  if (localVersion.storage_type === 'FULL' || remoteVersion.storage_type === 'FULL') {
    return [];
  }

  const localPaths = extractPaths(localVersion.delta_patch);
  const remotePaths = extractPaths(remoteVersion.delta_patch);

  return localPaths.filter(p => remotePaths.includes(p));
}

/**
 * Last Write Wins: higher lamport_time wins; ties broken by operation_id lex order.
 */
function lastWriteWins(localOp, remoteOp) {
  if (remoteOp.lamport_time > localOp.lamport_time) return 'remote';
  if (localOp.lamport_time > remoteOp.lamport_time) return 'local';
  // Tie-break by operation_id lexicographic
  return remoteOp.operation_id > localOp.operation_id ? 'remote' : 'local';
}

/**
 * Log a conflict to the conflict_log table.
 */
async function logConflict(client, {
  documentId,
  conflictPath,
  localOp,
  remoteOp,
  winner,
}) {
  const resolvedValue = winner === 'local' ? localOp.value : remoteOp.value;
  await client.query(`
    INSERT INTO conflict_log (
      document_id, conflict_path,
      local_operation_id, remote_operation_id,
      local_value, remote_value,
      local_lamport, remote_lamport,
      winning_operation_id, resolved_value, strategy
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'LAST_WRITE_WINS')
  `, [
    documentId,
    conflictPath,
    localOp.operation_id, remoteOp.operation_id,
    JSON.stringify(localOp.value), JSON.stringify(remoteOp.value),
    localOp.lamport_time, remoteOp.lamport_time,
    winner === 'local' ? localOp.operation_id : remoteOp.operation_id,
    JSON.stringify(resolvedValue),
  ]);
}

async function getConflicts() {
  const result = await pool.query(`
    SELECT
      cl.*,
      d.title as document_title,
      local_v.version_number as local_version,
      local_v.origin_node as local_node,
      remote_v.version_number as remote_version,
      remote_v.origin_node as remote_node,
      winning_v.version_number as winning_version,
      winning_v.origin_node as winning_node
    FROM conflict_log cl
    JOIN documents d ON cl.document_id = d.id
    LEFT JOIN document_versions local_v ON local_v.operation_id = cl.local_operation_id
    LEFT JOIN document_versions remote_v ON remote_v.operation_id = cl.remote_operation_id
    LEFT JOIN document_versions winning_v ON winning_v.operation_id = cl.winning_operation_id
    ORDER BY cl.created_at DESC
    LIMIT 100
  `);
  return result.rows;
}

module.exports = { detectConflicts, lastWriteWins, logConflict, getConflicts, extractPaths };
