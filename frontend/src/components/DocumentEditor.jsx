import React, { useState, useEffect } from 'react';
import { createDocument, listDocuments, getLatest } from '../api';

const DEFAULT_CONTENT = {
  title: "Project Specification v1",
  status: "draft",
  deadline: "2025-06-01",
  team: ["Alice", "Bob", "Carol"],
  features: [
    { id: 1, name: "Temporal versioning", status: "done" },
    { id: 2, name: "Conflict detection", status: "in-progress" },
    { id: 3, name: "Time-travel queries", status: "planned" }
  ],
  metadata: {
    priority: "high",
    budget: 50000
  }
};

export default function DocumentEditor({ selectedNode, onDocumentChange }) {
  const [documents, setDocuments] = useState([]);
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [latestContent, setLatestContent] = useState(null);
  const [newTitle, setNewTitle] = useState('Project Spec Alpha');
  const [newContent, setNewContent] = useState(JSON.stringify(DEFAULT_CONTENT, null, 2));
  const [contentError, setContentError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState('create'); // 'create' | 'view'

  async function loadDocuments() {
    try {
      const docs = await listDocuments(selectedNode);
      setDocuments(docs);
    } catch (e) {
      // Node offline
    }
  }

  async function loadLatest(docId) {
    try {
      const data = await getLatest(selectedNode, docId);
      setLatestContent(data);
    } catch (e) {
      setLatestContent(null);
    }
  }

  useEffect(() => { loadDocuments(); }, [selectedNode]);

  useEffect(() => {
    if (selectedDoc) loadLatest(selectedDoc);
  }, [selectedDoc, selectedNode]);

  async function handleCreate() {
    setContentError('');
    let parsed;
    try {
      parsed = JSON.parse(newContent);
    } catch (e) {
      setContentError('Invalid JSON: ' + e.message);
      return;
    }
    setLoading(true);
    try {
      const result = await createDocument(selectedNode, newTitle, parsed);
      setMessage(`✓ Created document ${result.id.slice(0, 8)}... as v1 FULL`);
      await loadDocuments();
      setSelectedDoc(result.id);
      onDocumentChange?.(result.id);
      setView('view');
    } catch (e) {
      setMessage('✗ Error: ' + (e.response?.data?.error || e.message));
    }
    setLoading(false);
  }

  function handleSelectDoc(id) {
    setSelectedDoc(id);
    onDocumentChange?.(id);
    setView('view');
  }

  return (
    <div className="card">
      <div className="card-header">
        <span style={{ color: 'var(--accent2)', fontSize: 14 }}>⬡</span>
        <span className="card-title">Document Store</span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
          <button
            style={{ fontSize: 10, ...(view === 'create' ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : {}) }}
            onClick={() => setView('create')}
          >+ New</button>
          <button
            style={{ fontSize: 10, ...(view === 'view' ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : {}) }}
            onClick={() => { setView('view'); loadDocuments(); }}
          >Browse</button>
        </div>
      </div>

      {view === 'create' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div>
            <div className="dim" style={{ fontSize: 10, marginBottom: 4 }}>DOCUMENT TITLE</div>
            <input
              value={newTitle}
              onChange={e => setNewTitle(e.target.value)}
              style={{ width: '100%' }}
              placeholder="Document title..."
            />
          </div>
          <div>
            <div className="dim" style={{ fontSize: 10, marginBottom: 4 }}>INITIAL JSON CONTENT</div>
            <textarea
              value={newContent}
              onChange={e => setNewContent(e.target.value)}
              style={{ width: '100%', height: 200, resize: 'vertical', fontFamily: 'var(--font-mono)', fontSize: 11 }}
            />
            {contentError && <div className="error-box">{contentError}</div>}
          </div>
          <button className="primary" onClick={handleCreate} disabled={loading}>
            {loading ? 'Creating...' : '▶ Create on ' + selectedNode}
          </button>
          {message && (
            <div className={message.startsWith('✓') ? 'success-box' : 'error-box'}>{message}</div>
          )}
        </div>
      )}

      {view === 'view' && (
        <div>
          <div className="dim" style={{ fontSize: 10, marginBottom: 8 }}>DOCUMENTS ON {selectedNode.toUpperCase()}</div>
          {documents.length === 0 ? (
            <div className="dim" style={{ fontSize: 11 }}>No documents yet</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {documents.map(doc => (
                <div
                  key={doc.id}
                  onClick={() => handleSelectDoc(doc.id)}
                  style={{
                    padding: '8px 12px',
                    background: selectedDoc === doc.id ? 'var(--bg3)' : 'transparent',
                    border: `1px solid ${selectedDoc === doc.id ? 'var(--accent)' : 'var(--border)'}`,
                    borderRadius: 4,
                    cursor: 'pointer',
                    transition: 'all 0.15s',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="bright">{doc.title}</span>
                    <span style={{ color: 'var(--accent2)', fontSize: 10 }}>v{doc.current_version}</span>
                  </div>
                  <div className="dim" style={{ fontSize: 10, marginTop: 2 }}>{doc.id.slice(0, 16)}...</div>
                </div>
              ))}
            </div>
          )}

          {latestContent && (
            <div style={{ marginTop: 12 }}>
              <div className="dim" style={{ fontSize: 10, marginBottom: 6 }}>LATEST CONTENT — v{latestContent.current_version}</div>
              <pre style={{ fontSize: 10, maxHeight: 200 }}>
                {JSON.stringify(latestContent.content, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
