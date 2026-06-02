import React, { useState, useEffect } from 'react';
import { getVersions } from '../api';
import { NODE_COLORS } from '../api';

export default function VersionTimeline({ selectedNode, selectedDoc }) {
  const [versions, setVersions] = useState([]);
  const [loading, setLoading] = useState(false);

  async function load() {
    if (!selectedDoc) return;
    setLoading(true);
    try {
      const data = await getVersions(selectedNode, selectedDoc);
      setVersions(data);
    } catch (e) {
      setVersions([]);
    }
    setLoading(false);
  }

  useEffect(() => { load(); }, [selectedDoc, selectedNode]);

  if (!selectedDoc) {
    return (
      <div className="card">
        <div className="card-header">
          <span style={{ color: 'var(--accent)', fontSize: 14 }}>⋮</span>
          <span className="card-title">Version Timeline</span>
        </div>
        <div className="dim" style={{ fontSize: 11 }}>Select a document to view versions</div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-header">
        <span style={{ color: 'var(--accent)', fontSize: 14 }}>⋮</span>
        <span className="card-title">Version Timeline</span>
        <span className="dim" style={{ fontSize: 10 }}>{versions.length} versions</span>
        <button onClick={load} style={{ marginLeft: 'auto', fontSize: 10 }}>↻</button>
      </div>

      {loading && <div className="loading">Loading versions...</div>}

      {!loading && versions.length === 0 && (
        <div className="dim" style={{ fontSize: 11 }}>No versions found on this node</div>
      )}

      {!loading && versions.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>Ver</th>
                <th>Type</th>
                <th>Lamport</th>
                <th>Wall Clock</th>
                <th>Origin</th>
                <th>Paths Changed</th>
                <th>Base Ver</th>
              </tr>
            </thead>
            <tbody>
              {[...versions].reverse().map(v => {
                const nodeColor = NODE_COLORS[v.origin_node] || 'var(--text)';
                const paths = v.storage_type === 'DELTA' && v.delta_patch
                  ? (Array.isArray(v.delta_patch) ? v.delta_patch : [])
                      .map(op => op.path).join(', ')
                  : '(full snapshot)';

                return (
                  <tr key={v.id}>
                    <td>
                      <span style={{ color: 'var(--accent2)', fontWeight: 700 }}>v{v.version_number}</span>
                    </td>
                    <td>
                      <span className={`tag tag-${v.storage_type?.toLowerCase()}`}>{v.storage_type}</span>
                    </td>
                    <td style={{ color: 'var(--accent)' }}>{v.lamport_time}</td>
                    <td style={{ fontSize: 10, color: 'var(--text-dim)' }}>
                      {v.wall_clock_time ? new Date(v.wall_clock_time).toISOString().replace('T', ' ').slice(0, 19) : '—'}
                    </td>
                    <td style={{ color: nodeColor, fontWeight: 600 }}>{v.origin_node}</td>
                    <td style={{ color: 'var(--text-dim)', fontSize: 10, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {paths || '—'}
                    </td>
                    <td style={{ color: 'var(--text-dim)' }}>
                      {v.base_version != null ? `v${v.base_version}` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
