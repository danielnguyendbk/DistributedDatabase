import React, { useState, useEffect } from 'react';
import {
  getReplicationPause,
  getReplicationQueue,
  retryReplication,
  setReplicationPause,
  NODE_IDS,
} from '../api';

export default function ReplicationPanel({ selectedNode }) {
  const [queue, setQueue] = useState([]);
  const [pauseState, setPauseState] = useState({});
  const [loading, setLoading] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryMsg, setRetryMsg] = useState('');

  async function load() {
    setLoading(true);
    try {
      const data = await getReplicationQueue(selectedNode);
      setQueue(data);
    } catch (e) {
      setQueue([]);
    }
    await loadPauseState();
    setLoading(false);
  }

  async function loadPauseState() {
    const states = await Promise.all(
      NODE_IDS.map(nodeId =>
        getReplicationPause(nodeId)
          .then(data => ({ nodeId, paused: Boolean(data.replication_paused), online: true }))
          .catch(() => ({ nodeId, paused: false, online: false }))
      )
    );
    setPauseState(Object.fromEntries(states.map(s => [s.nodeId, s])));
  }

  async function handleRetry() {
    setRetrying(true);
    setRetryMsg('');
    try {
      const result = await retryReplication(selectedNode);
      setRetryMsg(`✓ Retry complete: ${result.succeeded}/${result.retried} succeeded`);
      await load();
    } catch (e) {
      setRetryMsg('✗ ' + e.message);
    }
    setRetrying(false);
  }

  async function handlePause(nodeId) {
    setRetrying(true);
    setRetryMsg('');
    try {
      await setReplicationPause(nodeId, true);
      setRetryMsg(`Replication delivery paused on ${nodeId}`);
      await load();
    } catch (e) {
      setRetryMsg('Error: ' + e.message);
    }
    setRetrying(false);
  }

  async function handleResumeAll() {
    setRetrying(true);
    setRetryMsg('');
    try {
      await Promise.all(NODE_IDS.map(nodeId => setReplicationPause(nodeId, false).catch(() => null)));
      const results = await Promise.all(NODE_IDS.map(nodeId => retryReplication(nodeId).catch(() => null)));
      const retried = results.reduce((sum, item) => sum + (item?.retried || 0), 0);
      const succeeded = results.reduce((sum, item) => sum + (item?.succeeded || 0), 0);
      setRetryMsg(`Replication resumed: ${succeeded}/${retried} pending deliveries succeeded`);
      await load();
    } catch (e) {
      setRetryMsg('Error: ' + e.message);
    }
    setRetrying(false);
  }

  useEffect(() => { load(); }, [selectedNode]);

  const pending = queue.filter(q => q.status === 'PENDING');
  const sent = queue.filter(q => q.status === 'SENT');
  const failed = queue.filter(q => q.status === 'FAILED');

  return (
    <div className="card">
      <div className="card-header">
        <span style={{ color: 'var(--warn)', fontSize: 14 }}>⇄</span>
        <span className="card-title">Replication Queue</span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
          {pending.length > 0 && (
            <button
              className="success"
              onClick={handleRetry}
              disabled={retrying}
              style={{ fontSize: 10 }}
            >
              {retrying ? '...' : '↻ Retry Pending'}
            </button>
          )}
          <button onClick={load} style={{ fontSize: 10 }}>↻</button>
        </div>
      </div>

      {/* Demo partition controls */}
      <div style={{
        background: 'var(--bg)',
        border: '1px solid var(--border)',
        borderRadius: 4,
        padding: 10,
        marginBottom: 12,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        flexWrap: 'wrap',
      }}>
        <div style={{ marginRight: 'auto' }}>
          <div className="bright" style={{ fontSize: 11, fontWeight: 700 }}>Demo Partition</div>
          <div className="dim" style={{ fontSize: 10 }}>Node stays online, but inbound replication is held pending.</div>
        </div>
        {['node-b', 'node-c'].map(nodeId => {
          const state = pauseState[nodeId];
          const paused = Boolean(state?.paused);
          return (
            <button
              key={nodeId}
              onClick={() => handlePause(nodeId)}
              disabled={retrying || !state?.online || paused}
              style={{
                fontSize: 10,
                borderColor: paused ? 'var(--warn)' : 'var(--border)',
                color: paused ? 'var(--warn)' : 'var(--text)',
              }}
            >
              {paused ? `${nodeId} paused` : `Pause to ${nodeId}`}
            </button>
          );
        })}
        <button
          className="success"
          onClick={handleResumeAll}
          disabled={retrying}
          style={{ fontSize: 10 }}
        >
          Resume replication
        </button>
      </div>

      {/* Summary */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 12 }}>
        <div style={{
          flex: 1, background: 'var(--bg)', border: '1px solid var(--border)',
          borderRadius: 4, padding: '8px 12px', textAlign: 'center'
        }}>
          <div style={{ color: 'var(--warn)', fontSize: 20, fontWeight: 700 }}>{pending.length}</div>
          <div className="dim" style={{ fontSize: 10 }}>PENDING</div>
        </div>
        <div style={{
          flex: 1, background: 'var(--bg)', border: '1px solid var(--border)',
          borderRadius: 4, padding: '8px 12px', textAlign: 'center'
        }}>
          <div style={{ color: 'var(--success)', fontSize: 20, fontWeight: 700 }}>{sent.length}</div>
          <div className="dim" style={{ fontSize: 10 }}>SENT</div>
        </div>
        <div style={{
          flex: 1, background: 'var(--bg)', border: '1px solid var(--border)',
          borderRadius: 4, padding: '8px 12px', textAlign: 'center'
        }}>
          <div style={{ color: 'var(--danger)', fontSize: 20, fontWeight: 700 }}>{failed.length}</div>
          <div className="dim" style={{ fontSize: 10 }}>FAILED</div>
        </div>
      </div>

      {retryMsg && (
        <div className={retryMsg.startsWith('Error') ? 'error-box' : 'success-box'} style={{ marginBottom: 10 }}>
          {retryMsg}
        </div>
      )}

      {loading && <div className="loading">Loading queue...</div>}

      {!loading && queue.length === 0 && (
        <div className="dim" style={{ fontSize: 11 }}>Queue is empty</div>
      )}

      {!loading && queue.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>Status</th>
                <th>Target</th>
                <th>Operation ID</th>
                <th>Attempts</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {queue.map(item => (
                <tr key={item.id}>
                  <td><span className={`tag tag-${item.status?.toLowerCase()}`}>{item.status}</span></td>
                  <td style={{ color: 'var(--accent2)' }}>{item.target_node}</td>
                  <td style={{ fontSize: 10, color: 'var(--text-dim)' }}>{item.operation_id?.slice(0, 16)}...</td>
                  <td style={{ color: item.attempts > 2 ? 'var(--danger)' : 'var(--text)' }}>{item.attempts}</td>
                  <td style={{ fontSize: 10, color: 'var(--text-dim)' }}>
                    {new Date(item.created_at).toISOString().slice(11, 19)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
