import axios from 'axios';

const NODES = {
  'node-a': import.meta.env.VITE_NODE_A_URL || 'http://localhost:3001',
  'node-b': import.meta.env.VITE_NODE_B_URL || 'http://localhost:3002',
  'node-c': import.meta.env.VITE_NODE_C_URL || 'http://localhost:3003',
};

export function getNodeUrl(nodeId) {
  return NODES[nodeId] || NODES['node-a'];
}

export function api(nodeId) {
  return axios.create({
    baseURL: getNodeUrl(nodeId),
    timeout: 5000,
  });
}

export async function getHealth(nodeId) {
  try {
    const res = await api(nodeId).get('/health');
    return res.data;
  } catch {
    return { status: 'offline', node_id: nodeId };
  }
}

export async function getClusterStatus(nodeId = 'node-a') {
  try {
    const res = await api(nodeId).get('/cluster/status');
    return res.data;
  } catch {
    return { nodes: [], error: 'Failed' };
  }
}

export async function listDocuments(nodeId) {
  const res = await api(nodeId).get('/documents');
  return res.data;
}

export async function createDocument(nodeId, title, content) {
  const res = await api(nodeId).post('/documents', { title, content });
  return res.data;
}

export async function editDocument(nodeId, docId, patch) {
  const res = await api(nodeId).post(`/documents/${docId}/edit`, { patch });
  return res.data;
}

export async function getLatest(nodeId, docId) {
  const res = await api(nodeId).get(`/documents/${docId}/latest`);
  return res.data;
}

export async function getVersions(nodeId, docId) {
  const res = await api(nodeId).get(`/documents/${docId}/versions`);
  return res.data;
}

export async function getAtTime(nodeId, docId, time) {
  const res = await api(nodeId).get(`/documents/${docId}/at?time=${encodeURIComponent(time)}`);
  return res.data;
}

export async function getReconstructionPlan(nodeId, docId, time) {
  const res = await api(nodeId).get(`/documents/${docId}/reconstruction-plan?time=${encodeURIComponent(time)}`);
  return res.data;
}

export async function getStorageAnalysis(nodeId, docId) {
  const res = await api(nodeId).get(`/documents/${docId}/storage-analysis`);
  return res.data;
}

export async function getReplicationQueue(nodeId) {
  const res = await api(nodeId).get('/replication/queue');
  return res.data;
}

export async function retryReplication(nodeId) {
  const res = await api(nodeId).post('/replication/retry');
  return res.data;
}

export async function getReplicationStatus(nodeId) {
  const res = await api(nodeId).get('/replication/status');
  return res.data;
}

export async function getReplicationPause(nodeId) {
  const res = await api(nodeId).get('/replication/pause');
  return res.data;
}

export async function setReplicationPause(nodeId, paused) {
  const res = await api(nodeId).post('/replication/pause', { paused });
  return res.data;
}

export async function getConflicts(nodeId) {
  const res = await api(nodeId).get('/conflicts');
  return res.data;
}

export const NODE_IDS = ['node-a', 'node-b', 'node-c'];
export const NODE_COLORS = { 'node-a': 'var(--node-a)', 'node-b': 'var(--node-b)', 'node-c': 'var(--node-c)' };
