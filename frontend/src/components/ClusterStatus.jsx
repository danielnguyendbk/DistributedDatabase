import React, { useState, useEffect } from 'react';
import { getClusterStatus, getHealth, NODE_IDS, NODE_COLORS } from '../api';

export default function ClusterStatus({ selectedNode }) {
  const [nodes, setNodes] = useState([]);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    const results = await Promise.all(
      NODE_IDS.map(id => getHealth(id).then(h => ({ ...h, node_id: id })))
    );
    setNodes(results);
    setLoading(false);
  }

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 4000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="card">
      <div className="card-header">
        <span style={{ color: 'var(--accent3)', fontSize: 14 }}>◈</span>
        <span className="card-title">Cluster Status</span>
        {loading && <span className="loading dim">scanning...</span>}
        <button onClick={refresh} style={{ marginLeft: 'auto', fontSize: 10 }}>↻ Refresh</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
        {NODE_IDS.map(nodeId => {
          const node = nodes.find(n => n.node_id === nodeId) || {};
          const isOnline = node.status === 'online';
          const isPaused = isOnline && node.replication_paused;
          const color = NODE_COLORS[nodeId];
          const isSelected = selectedNode === nodeId;

          return (
            <div key={nodeId} style={{
              background: 'var(--bg3)',
              border: `1px solid ${isSelected ? color : 'var(--border)'}`,
              borderRadius: 5,
              padding: 12,
              position: 'relative',
              boxShadow: isSelected ? `0 0 12px ${color}25` : 'none',
              transition: 'all 0.2s',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ color, fontWeight: 700, fontSize: 13 }}>{nodeId}</span>
                <span
                  className={`tag ${isOnline ? 'tag-online' : 'tag-offline'}`}
                  style={isPaused ? {
                    background: 'var(--warn)20',
                    color: 'var(--warn)',
                    border: '1px solid var(--warn)50',
                  } : undefined}
                >
                  {isPaused ? 'PARTITIONED' : (isOnline ? 'ONLINE' : 'OFFLINE')}
                </span>
              </div>

              {isOnline ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="dim">lamport</span>
                    <span style={{ color: 'var(--accent2)' }}>{node.lamport_clock || 0}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="dim">docs</span>
                    <span className="bright">{node.document_count || 0}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="dim">versions</span>
                    <span className="bright">{node.version_count || 0}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="dim">pending rep.</span>
                    <span style={{ color: node.replication?.PENDING > 0 ? 'var(--warn)' : 'var(--success)' }}>
                      {node.replication?.PENDING || 0}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="dim">replication</span>
                    <span style={{ color: isPaused ? 'var(--warn)' : 'var(--success)' }}>
                      {isPaused ? 'paused' : 'receiving'}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="dim" style={{ fontSize: 11, marginTop: 4 }}>node unreachable</div>
              )}

              {isSelected && (
                <div style={{
                  position: 'absolute', top: 4, right: 4,
                  width: 5, height: 5, borderRadius: '50%',
                  background: color,
                  boxShadow: `0 0 6px ${color}`,
                }} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
