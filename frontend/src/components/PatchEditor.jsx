import React, { useState } from 'react';
import { editDocument } from '../api';

const EXAMPLE_PATCHES = [
  {
    label: 'Change status → in-review',
    patch: [{ op: 'replace', path: '/status', value: 'in-review' }]
  },
  {
    label: 'Update deadline',
    patch: [{ op: 'replace', path: '/deadline', value: '2025-08-15' }]
  },
  {
    label: 'Add new feature',
    patch: [{ op: 'add', path: '/features/3', value: { id: 4, name: 'Storage analysis', status: 'planned' } }]
  },
  {
    label: 'Update budget',
    patch: [{ op: 'replace', path: '/metadata/budget', value: 75000 }]
  },
  {
    label: 'Mark complete + update status',
    patch: [
      { op: 'replace', path: '/status', value: 'approved' },
      { op: 'replace', path: '/metadata/priority', value: 'critical' }
    ]
  },
];

export default function PatchEditor({ selectedNode, selectedDoc }) {
  const [patchText, setPatchText] = useState(JSON.stringify(EXAMPLE_PATCHES[0].patch, null, 2));
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [lastResult, setLastResult] = useState(null);

  function applyExample(ex) {
    setPatchText(JSON.stringify(ex.patch, null, 2));
  }

  async function handleApply() {
    if (!selectedDoc) {
      setMessage('✗ No document selected');
      return;
    }
    let patch;
    try {
      patch = JSON.parse(patchText);
    } catch (e) {
      setMessage('✗ Invalid JSON: ' + e.message);
      return;
    }
    setLoading(true);
    setMessage('');
    try {
      const result = await editDocument(selectedNode, selectedDoc, patch);
      setLastResult(result);
      setMessage(`✓ Applied → v${result.version} [${result.storage_type}] lamport=${result.lamport_time}`);
    } catch (e) {
      setMessage('✗ ' + (e.response?.data?.error || e.message));
    }
    setLoading(false);
  }

  return (
    <div className="card">
      <div className="card-header">
        <span style={{ color: 'var(--warn)', fontSize: 14 }}>⟳</span>
        <span className="card-title">JSON Patch Editor</span>
      </div>

      <div style={{ marginBottom: 10 }}>
        <div className="dim" style={{ fontSize: 10, marginBottom: 6 }}>QUICK EXAMPLES</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {EXAMPLE_PATCHES.map((ex, i) => (
            <button key={i} onClick={() => applyExample(ex)} style={{ fontSize: 10 }}>
              {ex.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ marginBottom: 10 }}>
        <div className="dim" style={{ fontSize: 10, marginBottom: 4 }}>PATCH ARRAY (JSON Patch RFC 6902)</div>
        <textarea
          value={patchText}
          onChange={e => setPatchText(e.target.value)}
          style={{
            width: '100%', height: 130, resize: 'vertical',
            fontFamily: 'var(--font-mono)', fontSize: 11,
          }}
          placeholder='[{ "op": "replace", "path": "/status", "value": "approved" }]'
        />
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button
          className="primary"
          onClick={handleApply}
          disabled={loading || !selectedDoc}
        >
          {loading ? 'Applying...' : '▶ Apply Patch to ' + selectedNode}
        </button>
        {!selectedDoc && <span className="dim" style={{ fontSize: 10 }}>← select a document first</span>}
      </div>

      {message && (
        <div className={message.startsWith('✓') ? 'success-box' : 'error-box'} style={{ marginTop: 8 }}>
          {message}
        </div>
      )}

      {lastResult && (
        <div style={{ marginTop: 10, fontSize: 11 }}>
          <div style={{ display: 'flex', gap: 12 }}>
            <div><span className="dim">version: </span><span style={{ color: 'var(--accent2)' }}>v{lastResult.version}</span></div>
            <div>
              <span className="dim">type: </span>
              <span className={`tag tag-${lastResult.storage_type?.toLowerCase()}`}>{lastResult.storage_type}</span>
            </div>
            <div><span className="dim">lamport: </span><span style={{ color: 'var(--accent)' }}>{lastResult.lamport_time}</span></div>
          </div>
          <div style={{ marginTop: 4 }}>
            <span className="dim">op_id: </span>
            <span style={{ fontSize: 10 }}>{lastResult.operation_id}</span>
          </div>
        </div>
      )}
    </div>
  );
}
