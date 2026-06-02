const jsonpatch = require('fast-json-patch');
const { pool } = require('../db');
const lamport = require('./lamport');

const NODE_ID = process.env.NODE_ID || 'node-a';

/**
 * Determine storage type: FULL for v1 or every 5th version, DELTA otherwise.
 */
function determineStorageType(versionNumber) {
  if (versionNumber === 1) return 'FULL';
  if (versionNumber % 6 === 0) return 'FULL';
  return 'DELTA';
}

/**
 * Reconstruct a document at a given version by applying deltas from nearest snapshot.
 */
async function reconstructAtVersion(client, documentId, targetVersion) {
  // Get all versions up to target
  const result = await client.query(`
    SELECT * FROM document_versions
    WHERE document_id = $1 AND version_number <= $2
    ORDER BY version_number ASC
  `, [documentId, targetVersion]);

  const versions = result.rows;
  if (versions.length === 0) return null;

  // Find the latest FULL snapshot <= targetVersion
  let snapshotIdx = -1;
  for (let i = versions.length - 1; i >= 0; i--) {
    if (versions[i].storage_type === 'FULL') {
      snapshotIdx = i;
      break;
    }
  }

  if (snapshotIdx === -1) return null;

  let doc = JSON.parse(JSON.stringify(versions[snapshotIdx].full_snapshot));

  // Apply deltas after snapshot
  for (let i = snapshotIdx + 1; i < versions.length; i++) {
    const v = versions[i];
    if (v.storage_type === 'DELTA' && v.delta_patch) {
      const patch = Array.isArray(v.delta_patch) ? v.delta_patch : JSON.parse(v.delta_patch);
      const result = jsonpatch.applyPatch(doc, jsonpatch.deepClone(patch));
      doc = result.newDocument;
    }
  }

  return doc;
}

/**
 * Time-travel: reconstruct document at a specific wall_clock_time.
 */
async function reconstructAtTime(documentId, targetTime) {
  const client = await pool.connect();
  try {
    // Find all versions <= targetTime
    const result = await client.query(`
      SELECT * FROM document_versions
      WHERE document_id = $1 AND wall_clock_time <= $2
      ORDER BY lamport_time ASC, version_number ASC
    `, [documentId, targetTime]);

    const allVersions = result.rows;
    if (allVersions.length === 0) return null;

    // Find nearest FULL snapshot
    let snapshotIdx = -1;
    for (let i = allVersions.length - 1; i >= 0; i--) {
      if (allVersions[i].storage_type === 'FULL') {
        snapshotIdx = i;
        break;
      }
    }

    if (snapshotIdx === -1) return null;

    const snapshot = allVersions[snapshotIdx];
    const deltasToApply = allVersions.slice(snapshotIdx + 1);
    const skippedDeltas = [];

    // All versions after target time (for context, not applied)
    const allAfter = await client.query(`
      SELECT * FROM document_versions
      WHERE document_id = $1 AND wall_clock_time > $2
      ORDER BY version_number ASC
    `, [documentId, targetTime]);

    let doc = JSON.parse(JSON.stringify(snapshot.full_snapshot));

    for (const v of deltasToApply) {
      if (v.storage_type === 'DELTA' && v.delta_patch) {
        const patch = Array.isArray(v.delta_patch) ? v.delta_patch : JSON.parse(v.delta_patch);
        try {
          const patchResult = jsonpatch.applyPatch(doc, jsonpatch.deepClone(patch));
          doc = patchResult.newDocument;
        } catch (e) {
          skippedDeltas.push({ version: v.version_number, reason: e.message });
        }
      }
    }

    return {
      reconstructedDocument: doc,
      nearestSnapshot: snapshot,
      appliedDeltas: deltasToApply.filter(v => v.storage_type === 'DELTA'),
      skippedDeltas,
      skippedVersions: allAfter.rows,
      reconstructionCost: {
        snapshotRead: 1,
        deltasApplied: deltasToApply.filter(v => v.storage_type === 'DELTA').length,
        totalVersionsScanned: allVersions.length,
      },
    };
  } finally {
    client.release();
  }
}

/**
 * Get storage analysis for a document.
 */
async function getStorageAnalysis(documentId) {
  const result = await pool.query(`
    SELECT * FROM document_versions
    WHERE document_id = $1
    ORDER BY version_number ASC
  `, [documentId]);

  const versions = result.rows;
  if (versions.length === 0) return null;

  // Full snapshot cost: store every version as FULL
  let fullOnlyBytes = 0;
  versions.forEach(v => {
    const snap = v.full_snapshot || v.delta_patch || {};
    fullOnlyBytes += JSON.stringify(snap).length;
  });

  // Delta only cost: first is FULL, rest are DELTA
  let deltaOnlyBytes = 0;
  versions.forEach((v, idx) => {
    if (idx === 0) {
      deltaOnlyBytes += JSON.stringify(v.full_snapshot || {}).length;
    } else {
      deltaOnlyBytes += JSON.stringify(v.delta_patch || v.full_snapshot || {}).length;
    }
  });

  // Hybrid cost: actual storage used
  let hybridBytes = 0;
  versions.forEach(v => {
    if (v.storage_type === 'FULL') {
      hybridBytes += JSON.stringify(v.full_snapshot || {}).length;
    } else {
      hybridBytes += JSON.stringify(v.delta_patch || {}).length;
    }
  });

  const fullVersions = versions.filter(v => v.storage_type === 'FULL');
  const deltaVersions = versions.filter(v => v.storage_type === 'DELTA');

  // Average deltas to replay for a query
  let totalDeltasForQuery = 0;
  versions.forEach(v => {
    // Find nearest snapshot before this version
    let deltasNeeded = 0;
    for (let i = versions.indexOf(v); i >= 0; i--) {
      if (versions[i].storage_type === 'FULL') break;
      deltasNeeded++;
    }
    totalDeltasForQuery += deltasNeeded;
  });

  return {
    totalVersions: versions.length,
    fullSnapshots: fullVersions.length,
    deltaVersions: deltaVersions.length,
    storageComparison: {
      fullSnapshotOnlyBytes: fullOnlyBytes,
      deltaOnlyBytes: deltaOnlyBytes,
      hybridBytes: hybridBytes,
      savingsVsFullOnly: ((fullOnlyBytes - hybridBytes) / fullOnlyBytes * 100).toFixed(1) + '%',
      overheadVsDeltaOnly: ((hybridBytes - deltaOnlyBytes) / deltaOnlyBytes * 100).toFixed(1) + '%',
    },
    averageDeltasToReplay: (totalDeltasForQuery / versions.length).toFixed(2),
    queryCostExplanation: `Hybrid strategy stores a FULL snapshot every 5 versions. ` +
      `On average, ${(totalDeltasForQuery / versions.length).toFixed(1)} deltas must be replayed per query. ` +
      `Pure delta would require replaying up to ${deltaVersions.length} deltas from v1. ` +
      `Pure full snapshots use ${fullOnlyBytes} bytes total vs ${hybridBytes} bytes for hybrid.`,
  };
}

module.exports = {
  determineStorageType,
  reconstructAtVersion,
  reconstructAtTime,
  getStorageAnalysis,
};
