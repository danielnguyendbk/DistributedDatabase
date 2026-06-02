import React, { useState, useEffect } from 'react';
import { getConflicts } from '../api';

export default function ConflictLog({ selectedNode }) {
  const [conflicts, setConflicts] = useState([]);
  const [loading, setLoading] = useState(false);

  function formatVersion(node, version) {
    return `${node || 'unknown'} ${version ? `v${version}` : 'version ?'}`;
  }

  async function load() {
    setLoading(true);
    try {
      const data = await getConflicts(selectedNode);
      setConflicts(data);
    } catch (e) {
      setConflicts([]);
    }
    setLoading(false);
  }

  useEffect(() => { load(); }, [selectedNode]);

  return (
    <div className="card">
      <div className="card-header">
        <span style={{ color: 'var(--danger)', fontSize: 14 }}>!</span>
        <span className="card-title">Conflict Log</span>
        <span className="dim" style={{ fontSize: 10 }}>LWW = Last Write Wins</span>
        <button onClick={load} style={{ marginLeft: 'auto', fontSize: 10 }}>Refresh</button>
      </div>

      {loading && <div className="loading">Loading conflicts...</div>}

      {!loading && conflicts.length === 0 && (
        <div className="dim" style={{ fontSize: 11 }}>No conflicts detected on this node</div>
      )}

      {!loading && conflicts.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {conflicts.map(c => (
            <div key={c.id} style={{
              background: 'var(--bg)',
              border: '1px solid var(--danger)30',
              borderLeft: '3px solid var(--danger)',
              borderRadius: 4,
              padding: 10,
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, gap: 10 }}>
                <div>
                  <span style={{ color: 'var(--danger)', fontWeight: 700 }}>Conflict</span>
                  <span style={{ marginLeft: 8, color: 'var(--accent)', fontSize: 12 }}>{c.conflict_path}</span>
                  <span style={{ marginLeft: 8, color: 'var(--text-dim)', fontSize: 10 }}>
                    doc {c.document_id?.slice(0, 8)}...
                  </span>
                </div>
                <span className="tag" style={{
                  background: 'var(--success)20',
                  color: 'var(--success)',
                  border: '1px solid var(--success)50',
                  fontSize: 9,
                }}>
                  {c.strategy}
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 11 }}>
                <div style={{
                  background: 'var(--bg2)',
                  borderRadius: 3,
                  padding: 8,
                  border: c.winning_operation_id === c.local_operation_id ? '1px solid var(--success)' : '1px solid var(--border)',
                }}>
                  <div className="dim" style={{ fontSize: 9, marginBottom: 3 }}>
                    LOCAL VALUE - {formatVersion(c.local_node, c.local_version)}
                  </div>
                  <pre style={{ fontSize: 10, padding: 0, background: 'none', border: 'none', maxHeight: 60 }}>
                    {JSON.stringify(c.local_value, null, 2)}
                  </pre>
                  <div style={{ fontSize: 9, color: 'var(--text-dim)', marginTop: 4 }}>
                    lamport={c.local_lamport} op=...{c.local_operation_id?.slice(-8)}
                  </div>
                </div>

                <div style={{
                  background: 'var(--bg2)',
                  borderRadius: 3,
                  padding: 8,
                  border: c.winning_operation_id === c.remote_operation_id ? '1px solid var(--success)' : '1px solid var(--border)',
                }}>
                  <div className="dim" style={{ fontSize: 9, marginBottom: 3 }}>
                    INCOMING VALUE - {formatVersion(c.remote_node, c.remote_version)}
                  </div>
                  <pre style={{ fontSize: 10, padding: 0, background: 'none', border: 'none', maxHeight: 60 }}>
                    {JSON.stringify(c.remote_value, null, 2)}
                  </pre>
                  <div style={{ fontSize: 9, color: 'var(--text-dim)', marginTop: 4 }}>
                    lamport={c.remote_lamport} op=...{c.remote_operation_id?.slice(-8)}
                  </div>
                </div>
              </div>

              <div style={{ marginTop: 6, fontSize: 10, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                <div>
                  <span className="dim">winner: </span>
                  <span style={{ color: 'var(--success)' }}>{formatVersion(c.winning_node, c.winning_version)}</span>
                </div>
                <div>
                  <span className="dim">winner value: </span>
                  <span style={{ color: 'var(--accent)' }}>{JSON.stringify(c.resolved_value)}</span>
                </div>
              </div>

              {c.document_title && (
                <div className="dim" style={{ fontSize: 9, marginTop: 4 }}>
                  {c.document_title} - {new Date(c.created_at).toISOString().slice(0, 19)}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
