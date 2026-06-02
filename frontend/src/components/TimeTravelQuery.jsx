import React, { useState } from 'react';
import { getReconstructionPlan } from '../api';

export default function TimeTravelQuery({ selectedNode, selectedDoc }) {
  const [targetTime, setTargetTime] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  function setNow() {
    setTargetTime(new Date().toISOString());
  }

  function setMinutesAgo(mins) {
    const t = new Date(Date.now() - mins * 60 * 1000);
    setTargetTime(t.toISOString());
  }

  async function handleQuery() {
    if (!selectedDoc) { setError('No document selected'); return; }
    if (!targetTime) { setError('Enter a target time'); return; }
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const data = await getReconstructionPlan(selectedNode, selectedDoc, targetTime);
      setResult(data);
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    }
    setLoading(false);
  }

  return (
    <div className="card">
      <div className="card-header">
        <span style={{ color: 'var(--accent3)', fontSize: 14 }}>⏰</span>
        <span className="card-title">Time-Travel Query</span>
      </div>

      {!selectedDoc && (
        <div className="dim" style={{ fontSize: 11 }}>Select a document to query</div>
      )}

      {selectedDoc && (
        <>
          <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
            <button style={{ fontSize: 10 }} onClick={setNow}>Now</button>
            <button style={{ fontSize: 10 }} onClick={() => setMinutesAgo(1)}>-1 min</button>
            <button style={{ fontSize: 10 }} onClick={() => setMinutesAgo(5)}>-5 min</button>
            <button style={{ fontSize: 10 }} onClick={() => setMinutesAgo(30)}>-30 min</button>
          </div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
            <input
              value={targetTime}
              onChange={e => setTargetTime(e.target.value)}
              style={{ flex: 1 }}
              placeholder="2025-06-01T12:00:00.000Z"
            />
            <button className="primary" onClick={handleQuery} disabled={loading}>
              {loading ? '...' : '▶ Query'}
            </button>
          </div>

          {error && <div className="error-box">{error}</div>}

          {result && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 6 }}>
              {/* Reconstruction cost */}
              <div style={{
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                borderRadius: 4,
                padding: 10,
              }}>
                <div className="dim" style={{ fontSize: 10, marginBottom: 6 }}>RECONSTRUCTION COST</div>
                <div style={{ display: 'flex', gap: 16, fontSize: 11 }}>
                  <div>
                    <span className="dim">snapshot reads: </span>
                    <span className="accent">{result.reconstruction_cost?.snapshotRead}</span>
                  </div>
                  <div>
                    <span className="dim">deltas applied: </span>
                    <span style={{ color: 'var(--delta-color)' }}>{result.reconstruction_cost?.deltasApplied}</span>
                  </div>
                  <div>
                    <span className="dim">versions scanned: </span>
                    <span className="bright">{result.reconstruction_cost?.totalVersionsScanned}</span>
                  </div>
                </div>
              </div>

              {/* Nearest snapshot */}
              {result.nearest_snapshot && (
                <div>
                  <div className="dim" style={{ fontSize: 10, marginBottom: 4 }}>
                    NEAREST SNAPSHOT — v{result.nearest_snapshot.version_number}
                    <span className="tag tag-full" style={{ marginLeft: 6 }}>FULL</span>
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--text-dim)' }}>
                    @ {new Date(result.nearest_snapshot.wall_clock_time).toISOString()}
                    &nbsp;·&nbsp;lamport={result.nearest_snapshot.lamport_time}
                    &nbsp;·&nbsp;origin={result.nearest_snapshot.origin_node}
                  </div>
                </div>
              )}

              {/* Applied deltas */}
              {result.applied_deltas?.length > 0 && (
                <div>
                  <div className="dim" style={{ fontSize: 10, marginBottom: 4 }}>
                    APPLIED DELTAS ({result.applied_deltas.length})
                  </div>
                  {result.applied_deltas.map(d => (
                    <div key={d.id} style={{
                      fontSize: 10, padding: '3px 0',
                      borderBottom: '1px solid var(--border)',
                    }}>
                      <span className="tag tag-delta" style={{ marginRight: 6 }}>v{d.version_number}</span>
                      <span className="dim">{new Date(d.wall_clock_time).toISOString().slice(11, 19)}</span>
                      <span style={{ marginLeft: 8 }}>
                        {Array.isArray(d.delta_patch)
                          ? d.delta_patch.map(op => op.path).join(', ')
                          : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Skipped versions */}
              {result.skipped_versions?.length > 0 && (
                <div className="dim" style={{ fontSize: 10 }}>
                  Skipped {result.skipped_versions.length} version(s) after target time
                </div>
              )}

              {/* Reconstructed document */}
              <div>
                <div className="dim" style={{ fontSize: 10, marginBottom: 4 }}>RECONSTRUCTED DOCUMENT</div>
                <pre style={{ fontSize: 10, maxHeight: 220 }}>
                  {JSON.stringify(result.reconstructed_document, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
