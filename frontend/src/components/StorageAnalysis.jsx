import React, { useState, useEffect } from 'react';
import { getStorageAnalysis } from '../api';

function Bar({ label, value, max, color }) {
  const pct = max > 0 ? (value / max) * 100 : 0;
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3, fontSize: 11 }}>
        <span style={{ color }}>{label}</span>
        <span className="bright">{value.toLocaleString()} bytes</span>
      </div>
      <div style={{ background: 'var(--bg)', borderRadius: 3, height: 8, overflow: 'hidden' }}>
        <div style={{
          width: `${pct}%`,
          height: '100%',
          background: color,
          borderRadius: 3,
          transition: 'width 0.5s ease',
          boxShadow: `0 0 8px ${color}60`,
        }} />
      </div>
    </div>
  );
}

export default function StorageAnalysis({ selectedNode, selectedDoc }) {
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    if (!selectedDoc) return;
    setLoading(true);
    setError('');
    try {
      const data = await getStorageAnalysis(selectedNode, selectedDoc);
      setAnalysis(data);
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    }
    setLoading(false);
  }

  useEffect(() => { load(); }, [selectedDoc, selectedNode]);

  if (!selectedDoc) {
    return (
      <div className="card">
        <div className="card-header">
          <span style={{ color: 'var(--accent2)', fontSize: 14 }}>📊</span>
          <span className="card-title">Storage Analysis</span>
        </div>
        <div className="dim" style={{ fontSize: 11 }}>Select a document to analyze storage</div>
      </div>
    );
  }

  const sc = analysis?.storageComparison;
  const maxBytes = sc ? Math.max(sc.fullSnapshotOnlyBytes, sc.deltaOnlyBytes, sc.hybridBytes) : 1;

  return (
    <div className="card">
      <div className="card-header">
        <span style={{ color: 'var(--accent2)', fontSize: 14 }}>📊</span>
        <span className="card-title">Storage Analysis</span>
        <button onClick={load} style={{ marginLeft: 'auto', fontSize: 10 }}>↻</button>
      </div>

      {loading && <div className="loading">Analyzing...</div>}
      {error && <div className="error-box">{error}</div>}

      {analysis && (
        <div>
          {/* Stats row */}
          <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
            {[
              { label: 'Total Versions', value: analysis.totalVersions, color: 'var(--text-bright)' },
              { label: 'FULL Snapshots', value: analysis.fullSnapshots, color: 'var(--full-color)' },
              { label: 'DELTA Versions', value: analysis.deltaVersions, color: 'var(--delta-color)' },
              { label: 'Avg Deltas/Query', value: analysis.averageDeltasToReplay, color: 'var(--warn)' },
            ].map(s => (
              <div key={s.label} style={{
                flex: 1, textAlign: 'center',
                background: 'var(--bg)', border: '1px solid var(--border)',
                borderRadius: 4, padding: '8px 6px',
              }}>
                <div style={{ color: s.color, fontSize: 18, fontWeight: 700 }}>{s.value}</div>
                <div className="dim" style={{ fontSize: 9, marginTop: 2 }}>{s.label}</div>
              </div>
            ))}
          </div>

          {/* Storage comparison bars */}
          <div className="dim" style={{ fontSize: 10, marginBottom: 10 }}>STORAGE COMPARISON</div>
          <Bar label="Full Snapshot Only" value={sc.fullSnapshotOnlyBytes} max={maxBytes} color="var(--danger)" />
          <Bar label="Delta Only" value={sc.deltaOnlyBytes} max={maxBytes} color="var(--delta-color)" />
          <Bar label="Hybrid (Actual)" value={sc.hybridBytes} max={maxBytes} color="var(--success)" />

          {/* Savings */}
          <div style={{ display: 'flex', gap: 10, marginTop: 10, fontSize: 11 }}>
            <div style={{
              flex: 1, background: 'var(--success)10', border: '1px solid var(--success)30',
              borderRadius: 4, padding: '6px 10px',
            }}>
              <span className="dim">Savings vs full-only: </span>
              <span style={{ color: 'var(--success)', fontWeight: 700 }}>{sc.savingsVsFullOnly}</span>
            </div>
            <div style={{
              flex: 1, background: 'var(--warn)10', border: '1px solid var(--warn)30',
              borderRadius: 4, padding: '6px 10px',
            }}>
              <span className="dim">Overhead vs delta-only: </span>
              <span style={{ color: 'var(--warn)', fontWeight: 700 }}>{sc.overheadVsDeltaOnly}</span>
            </div>
          </div>

          {/* Explanation */}
          <div style={{
            marginTop: 12,
            background: 'var(--bg)',
            border: '1px solid var(--border)',
            borderRadius: 4, padding: 10, fontSize: 10,
            color: 'var(--text-dim)', lineHeight: 1.7,
          }}>
            {analysis.queryCostExplanation}
          </div>
        </div>
      )}
    </div>
  );
}
