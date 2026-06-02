import React, { useState } from 'react';
import ClusterStatus from './components/ClusterStatus';
import DocumentEditor from './components/DocumentEditor';
import PatchEditor from './components/PatchEditor';
import VersionTimeline from './components/VersionTimeline';
import TimeTravelQuery from './components/TimeTravelQuery';
import ReplicationPanel from './components/ReplicationPanel';
import ConflictLog from './components/ConflictLog';
import StorageAnalysis from './components/StorageAnalysis';
import { NODE_IDS, NODE_COLORS } from './api';

const TABS = [
  { id: 'dashboard', label: '⬡ Dashboard' },
  { id: 'editor', label: '✎ Edit' },
  { id: 'timetravel', label: '⏰ Time-Travel' },
  { id: 'replication', label: '⇄ Replication' },
  { id: 'conflicts', label: '⚡ Conflicts' },
  { id: 'storage', label: '📊 Storage' },
];

export default function App() {
  const [selectedNode, setSelectedNode] = useState('node-a');
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [activeTab, setActiveTab] = useState('dashboard');

  const nodeColor = NODE_COLORS[selectedNode];

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* Header */}
      <header style={{
        background: 'var(--bg2)',
        borderBottom: '1px solid var(--border)',
        padding: '10px 20px',
        display: 'flex',
        alignItems: 'center',
        gap: 16,
        position: 'sticky',
        top: 0,
        zIndex: 100,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ color: 'var(--accent)', fontSize: 18, fontWeight: 700 }}>⬡</span>
          <div>
            <div style={{ color: 'var(--text-bright)', fontWeight: 700, fontSize: 13, letterSpacing: 1 }}>
              TEMPORAL<span style={{ color: 'var(--accent)' }}>DB</span>
            </div>
            <div style={{ color: 'var(--text-dim)', fontSize: 9, letterSpacing: 2 }}>
              DISTRIBUTED TEMPORAL JSON STORE
            </div>
          </div>
        </div>

        {/* Node selector */}
        <div style={{ display: 'flex', gap: 6, marginLeft: 20 }}>
          {NODE_IDS.map(id => (
            <button
              key={id}
              onClick={() => setSelectedNode(id)}
              style={{
                borderColor: selectedNode === id ? NODE_COLORS[id] : 'var(--border)',
                color: selectedNode === id ? NODE_COLORS[id] : 'var(--text-dim)',
                background: selectedNode === id ? `${NODE_COLORS[id]}15` : 'transparent',
                fontWeight: selectedNode === id ? 700 : 400,
                fontSize: 11,
                boxShadow: selectedNode === id ? `0 0 8px ${NODE_COLORS[id]}25` : 'none',
              }}
            >
              {id}
            </button>
          ))}
        </div>

        {selectedDoc && (
          <div style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--text-dim)' }}>
            Active doc: <span style={{ color: 'var(--accent)' }}>{selectedDoc.slice(0, 16)}...</span>
          </div>
        )}

        <div style={{ marginLeft: selectedDoc ? 0 : 'auto', fontSize: 10, color: 'var(--text-dim)' }}>
          Viewing via <span style={{ color: nodeColor, fontWeight: 700 }}>{selectedNode}</span>
        </div>
      </header>

      {/* Tab navigation */}
      <nav style={{
        background: 'var(--bg2)',
        borderBottom: '1px solid var(--border)',
        padding: '0 20px',
        display: 'flex',
        gap: 0,
      }}>
        {TABS.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              borderRadius: 0,
              border: 'none',
              borderBottom: `2px solid ${activeTab === tab.id ? 'var(--accent)' : 'transparent'}`,
              color: activeTab === tab.id ? 'var(--accent)' : 'var(--text-dim)',
              padding: '10px 16px',
              background: 'transparent',
              fontWeight: activeTab === tab.id ? 700 : 400,
              fontSize: 11,
              transition: 'all 0.15s',
            }}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {/* Main content */}
      <main style={{ flex: 1, padding: 20, maxWidth: 1400, margin: '0 auto', width: '100%' }}>

        {activeTab === 'dashboard' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <ClusterStatus selectedNode={selectedNode} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <DocumentEditor
                selectedNode={selectedNode}
                onDocumentChange={setSelectedDoc}
              />
              <VersionTimeline
                selectedNode={selectedNode}
                selectedDoc={selectedDoc}
              />
            </div>
          </div>
        )}

        {activeTab === 'editor' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <DocumentEditor
                selectedNode={selectedNode}
                onDocumentChange={setSelectedDoc}
              />
              <PatchEditor
                selectedNode={selectedNode}
                selectedDoc={selectedDoc}
              />
            </div>
            <VersionTimeline
              selectedNode={selectedNode}
              selectedDoc={selectedDoc}
            />
          </div>
        )}

        {activeTab === 'timetravel' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <TimeTravelQuery
              selectedNode={selectedNode}
              selectedDoc={selectedDoc}
            />
            <VersionTimeline
              selectedNode={selectedNode}
              selectedDoc={selectedDoc}
            />
          </div>
        )}

        {activeTab === 'replication' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <ClusterStatus selectedNode={selectedNode} />
            <ReplicationPanel selectedNode={selectedNode} />
          </div>
        )}

        {activeTab === 'conflicts' && (
          <ConflictLog selectedNode={selectedNode} />
        )}

        {activeTab === 'storage' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <StorageAnalysis
              selectedNode={selectedNode}
              selectedDoc={selectedDoc}
            />
            <VersionTimeline
              selectedNode={selectedNode}
              selectedDoc={selectedDoc}
            />
          </div>
        )}
      </main>

      {/* Footer */}
      <footer style={{
        background: 'var(--bg2)',
        borderTop: '1px solid var(--border)',
        padding: '8px 20px',
        display: 'flex',
        justifyContent: 'space-between',
        fontSize: 10,
        color: 'var(--text-dim)',
      }}>
        <span>TemporalDB · 3-Node Distributed Temporal JSON Store</span>
        <span>Lamport Clocks · Eventual Consistency · Last Write Wins</span>
      </footer>
    </div>
  );
}
