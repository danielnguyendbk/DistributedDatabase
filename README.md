# Distributed Temporal JSON Store

A 3-node distributed JSON document store for demonstrating temporal versioning, asynchronous replication, time-travel queries, replication retry, and conflict detection with Last Write Wins.

The project is intentionally small and demo-friendly. Each backend node has its own PostgreSQL database. Nodes replicate document versions to each other asynchronously.

## Services

| Service | Container | Browser/API URL | Docker internal URL |
| --- | --- | --- | --- |
| Frontend | `web` | `http://localhost:5173` | n/a |
| Node A | `node-a` | `http://localhost:3001` | `http://node-a:3001` |
| Node B | `node-b` | `http://localhost:3002` | `http://node-b:3001` |
| Node C | `node-c` | `http://localhost:3003` | `http://node-c:3001` |
| DB A | `db-a` | n/a | `db-a:5432` |
| DB B | `db-b` | n/a | `db-b:5432` |
| DB C | `db-c` | n/a | `db-c:5432` |

Important: inside Docker, all backend nodes listen on port `3001`. The host ports `3001`, `3002`, and `3003` are only for your browser or local API calls.

## Quick Start

Start everything:

```powershell
docker compose up -d --build
```

Open the frontend:

```text
http://localhost:5173
```

Check the cluster:

```powershell
docker exec node-a wget -qO- http://localhost:3001/health
docker exec node-a wget -qO- http://node-b:3001/health
docker exec node-a wget -qO- http://node-c:3001/health
```

Follow logs:

```powershell
docker logs node-a --tail 100
docker logs node-b --tail 100
docker logs node-c --tail 100
```

## Clean Reset

This deletes all database data and starts from an empty cluster:

```powershell
docker compose down -v
docker compose up -d --build
```

Use this before recording a clean demo.

## Project Structure

```text
backend/
  src/
    index.js                 Express app entry point
    db/
      index.js               PostgreSQL pool and schema init
      schema.sql             Tables and indexes
    routes/
      documents.js           Create documents and apply JSON Patch edits
      internal.js            Receives replicated versions
      replication.js         Queue, retry, and demo pause endpoints
      cluster.js             Health and status endpoints
      conflicts.js           Conflict log endpoint
    services/
      versioning.js          FULL/DELTA storage and time-travel reconstruction
      replication.js         Peer discovery, async replication, retry queue
      conflict.js            Same-path conflict detection and LWW metadata
      lamport.js             Lamport clock logic

frontend/
  src/
    App.jsx                  Tab layout
    api/index.js             Axios API helpers
    components/              Dashboard panels

docker-compose.yml           3 nodes, 3 databases, frontend
```

## Core Concepts

### Versioning

Documents are stored as a hybrid of full snapshots and JSON Patch deltas.

| Version | Storage type | Meaning |
| --- | --- | --- |
| `v1` | `FULL` | Complete JSON snapshot |
| `v2` to `v4` | `DELTA` | JSON Patch only |
| `v5` | `FULL` | Complete JSON snapshot |
| `v6` to `v9` | `DELTA` | JSON Patch only |
| `v10` | `FULL` | Complete JSON snapshot |

The rule is implemented in `backend/src/services/versioning.js`:

```js
if (versionNumber === 1) return 'FULL';
if (versionNumber % 5 === 0) return 'FULL';
return 'DELTA';
```

### Replication

Normal writes do not block on other nodes. After a local document version is committed, the node asynchronously sends it to peer nodes using:

```text
POST /internal/replicate
```

If delivery fails, the sender stores the event in `replication_queue` as `PENDING`.

Retry pending deliveries:

```powershell
Invoke-RestMethod -Method Post http://localhost:3001/replication/retry
```

### Demo Replication Pause

The demo pause mechanism is not a real network firewall. It is an in-memory backend flag that makes a node reject inbound replication while keeping its normal API online.

This is useful for creating controlled divergent edits:

- The node stays `ONLINE`.
- The frontend can still edit documents on that node.
- Inbound `POST /internal/replicate` returns `423`.
- The sender keeps the event as `PENDING`.
- After resume, pending events can be retried.

Pause inbound replication on node C:

```powershell
Invoke-RestMethod `
  -Method Post `
  -Uri http://localhost:3003/replication/pause `
  -ContentType "application/json" `
  -Body '{"paused":true}'
```

Resume inbound replication on node C:

```powershell
Invoke-RestMethod `
  -Method Post `
  -Uri http://localhost:3003/replication/pause `
  -ContentType "application/json" `
  -Body '{"paused":false}'
```

Check pause state:

```powershell
Invoke-RestMethod http://localhost:3003/replication/pause
```

The frontend also exposes these controls in the Replication tab:

- `Pause to node-b`
- `Pause to node-c`
- `Resume replication`

## Main Demo Flow

### 1. Reset data

```powershell
docker compose down -v
docker compose up -d --build
```

Open:

```text
http://localhost:5173
```

### 2. Create a document on node-a

In the Dashboard or Edit tab:

1. Select `node-a`.
2. Create the default document.
3. Wait for node-b and node-c to receive `v1 FULL`.

Expected:

```text
node-a: v1 FULL, origin node-a
node-b: v1 FULL, origin node-a
node-c: v1 FULL, origin node-a
```

### 3. Show normal versioning

On a synced node, apply several patches:

```json
[
  { "op": "replace", "path": "/status", "value": "in-review" }
]
```

```json
[
  { "op": "replace", "path": "/metadata/budget", "value": 55000 }
]
```

Expected timeline:

```text
v1 FULL
v2 DELTA
v3 DELTA
v4 DELTA
v5 FULL
```

### 4. Show time travel

Open the Time-Travel tab.

Query a timestamp between versions. The result should show:

- reconstructed JSON at that time
- nearest full snapshot
- applied deltas
- reconstruction cost

### 5. Show replication retry

Stop node C:

```powershell
docker stop node-c
```

Apply an edit on node-a.

Expected:

- node-a remains online
- node-b receives the edit
- node-c is `OFFLINE`
- node-a has a `PENDING` queue item for node-c

Restart node C:

```powershell
docker start node-c
```

Retry:

```powershell
Invoke-RestMethod -Method Post http://localhost:3001/replication/retry
```

Expected:

- pending item becomes `SENT`
- node-c catches up

## Controlled Conflict Demo

Use this flow when you need node-b and node-c to edit the same JSON path from the same base version.

### Goal

Create two divergent edits:

```text
node-b: base v1, path /metadata/budget, value 60000
node-c: base v1, path /metadata/budget, value 70000
```

Then resume replication so the updates meet and conflict detection logs the conflict.

### Steps

1. Reset data.

```powershell
docker compose down -v
docker compose up -d --build
```

2. Create the default document on node-a.

3. Wait until node-b and node-c both have `v1 FULL`.

4. Open the Replication tab.

5. Click both controls:

```text
Pause to node-b
Pause to node-c
```

Pausing both directions makes the demo easier to reason about. Both nodes remain editable and should show `PARTITIONED`, not `OFFLINE`.

6. Select node-b and apply:

```json
[
  {
    "op": "replace",
    "path": "/metadata/budget",
    "value": 60000
  }
]
```

Expected on node-b:

```text
v1 FULL, origin node-a
v2 DELTA, origin node-b, base v1, path /metadata/budget
```

7. Select node-c and apply:

```json
[
  {
    "op": "replace",
    "path": "/metadata/budget",
    "value": 70000
  }
]
```

Expected on node-c:

```text
v1 FULL, origin node-a
v2 DELTA, origin node-c, base v1, path /metadata/budget
```

8. Click:

```text
Resume replication
```

This resumes all nodes and retries pending queues.

9. Open the Conflicts tab.

Expected conflict log:

```text
document id: <uuid>
path: /metadata/budget
local value: 60000 or 70000
incoming value: 70000 or 60000
local node/version: node-b v2 or node-c v2
incoming node/version: opposite node/version
strategy: LAST_WRITE_WINS
winner: node/version/value selected by Lamport time, then operation_id tie-break
```

Note: because each database has `UNIQUE(document_id, version_number)`, an incoming divergent `v2` may be stored as the next local version slot, for example `v3`, on the receiving node. Its `base_version` remains `v1`, so the timeline still shows the divergent base correctly.

## API Reference

Replace the base URL depending on the node:

```text
node-a: http://localhost:3001
node-b: http://localhost:3002
node-c: http://localhost:3003
```

### Documents

Create document:

```http
POST /documents
Content-Type: application/json
```

```json
{
  "title": "Project Spec Alpha",
  "content": {
    "title": "Project Specification v1",
    "status": "draft",
    "metadata": {
      "priority": "high",
      "budget": 50000
    }
  }
}
```

Apply JSON Patch:

```http
POST /documents/:id/edit
Content-Type: application/json
```

```json
{
  "patch": [
    { "op": "replace", "path": "/metadata/budget", "value": 60000 }
  ]
}
```

Read documents:

```http
GET /documents
GET /documents/:id/latest
GET /documents/:id/versions
GET /documents/:id/at?time=<ISO timestamp>
GET /documents/:id/reconstruction-plan?time=<ISO timestamp>
GET /documents/:id/storage-analysis
```

### Replication

```http
GET  /replication/queue
GET  /replication/status
GET  /replication/pause
POST /replication/pause
POST /replication/retry
POST /internal/replicate
```

Pause body:

```json
{ "paused": true }
```

Resume body:

```json
{ "paused": false }
```

### Cluster

```http
GET /health
GET /cluster/status
```

Health includes:

```json
{
  "status": "online",
  "node_id": "node-c",
  "replication_paused": false,
  "replication": {
    "PENDING": 0,
    "SENT": 0,
    "FAILED": 0
  }
}
```

### Conflicts

```http
GET /conflicts
```

Conflict rows include:

- `document_id`
- `document_title`
- `conflict_path`
- `local_value`
- `remote_value`
- `local_lamport`
- `remote_lamport`
- `local_node`
- `remote_node`
- `local_version`
- `remote_version`
- `winning_node`
- `winning_version`
- `resolved_value`
- `strategy`

## Useful Commands

Check Compose environment:

```powershell
docker compose config | findstr "NODE_A_URL NODE_B_URL NODE_C_URL"
```

Check container env:

```powershell
docker exec node-a printenv | findstr NODE_
docker exec node-b printenv | findstr NODE_
docker exec node-c printenv | findstr NODE_
```

Check internal connectivity:

```powershell
docker exec node-a wget -qO- http://node-b:3001/health
docker exec node-a wget -qO- http://node-c:3001/health
```

Read queues:

```powershell
Invoke-RestMethod http://localhost:3001/replication/queue
Invoke-RestMethod http://localhost:3002/replication/queue
Invoke-RestMethod http://localhost:3003/replication/queue
```

Retry all nodes:

```powershell
Invoke-RestMethod -Method Post http://localhost:3001/replication/retry
Invoke-RestMethod -Method Post http://localhost:3002/replication/retry
Invoke-RestMethod -Method Post http://localhost:3003/replication/retry
```

Resume all nodes:

```powershell
Invoke-RestMethod -Method Post http://localhost:3001/replication/pause -ContentType "application/json" -Body '{"paused":false}'
Invoke-RestMethod -Method Post http://localhost:3002/replication/pause -ContentType "application/json" -Body '{"paused":false}'
Invoke-RestMethod -Method Post http://localhost:3003/replication/pause -ContentType "application/json" -Body '{"paused":false}'
```

## Troubleshooting

### Node is online but does not receive replication

Check whether it is partitioned:

```powershell
Invoke-RestMethod http://localhost:3002/replication/pause
Invoke-RestMethod http://localhost:3003/replication/pause
```

If paused, resume and retry:

```powershell
Invoke-RestMethod -Method Post http://localhost:3003/replication/pause -ContentType "application/json" -Body '{"paused":false}'
Invoke-RestMethod -Method Post http://localhost:3001/replication/retry
```

### Node is offline

Check container status:

```powershell
docker compose ps
```

Start missing container:

```powershell
docker start node-b
docker start node-c
```

### Replication logs show connection refused

Make sure backend node environment uses Docker internal ports:

```text
NODE_A_URL=http://node-a:3001
NODE_B_URL=http://node-b:3001
NODE_C_URL=http://node-c:3001
```

Recreate containers after changing Compose env:

```powershell
docker compose up -d --build --force-recreate node-a node-b node-c
```

### Frontend shows Network Error

That means the node API is unreachable. This is different from `PARTITIONED`.

- `OFFLINE`: API cannot be reached.
- `PARTITIONED`: API works, but inbound replication is paused.

### Frontend build fails with `vite is not recognized`

Install frontend dependencies:

```powershell
cd frontend
npm install
npm run build
```

## Notes

- Demo pause state is in memory. It resets when a node container restarts.
- Normal JSON Patch edit behavior is unchanged.
- Normal replication behavior is unchanged unless a node is explicitly paused.
- The project is designed for demonstration, not production consensus.
