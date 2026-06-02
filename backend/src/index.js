require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { initDb } = require('./db');

const documentsRouter = require('./routes/documents');
const internalRouter = require('./routes/internal');
const replicationRouter = require('./routes/replication');
const clusterRouter = require('./routes/cluster');
const conflictsRouter = require('./routes/conflicts');

const NODE_ID = process.env.NODE_ID || 'node-a';
const PORT = parseInt(process.env.PORT || '3001');

const app = express();

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Request logging
app.use((req, res, next) => {
  console.log(`[${NODE_ID}] ${req.method} ${req.path}`);
  next();
});

// Routes
app.use('/documents', documentsRouter);
app.use('/internal', internalRouter);
app.use('/replication', replicationRouter);
app.use('/conflicts', conflictsRouter);
app.use('/', clusterRouter); // health + cluster

// Start server
async function start() {
  try {
    // Retry DB connection with backoff
    let retries = 10;
    while (retries > 0) {
      try {
        await initDb();
        break;
      } catch (err) {
        retries--;
        if (retries === 0) throw err;
        console.log(`[${NODE_ID}] DB not ready, retrying in 3s... (${retries} left)`);
        await new Promise(r => setTimeout(r, 3000));
      }
    }

    app.listen(PORT, () => {
      console.log(`[${NODE_ID}] Server running on port ${PORT}`);
    });
  } catch (err) {
    console.error(`[${NODE_ID}] Fatal startup error:`, err);
    process.exit(1);
  }
}

start();
