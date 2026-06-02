const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'temporal_db',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

async function initDb() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf8');
  const client = await pool.connect();
  try {
    await client.query(schema);

    // Initialize lamport clock if not exists
    const nodeId = process.env.NODE_ID || 'node-a';
    await client.query(`
      INSERT INTO lamport_clock (id, clock_value, node_id)
      VALUES (1, 0, $1)
      ON CONFLICT (id) DO NOTHING
    `, [nodeId]);

    console.log(`[DB] Schema initialized for node ${nodeId}`);
  } finally {
    client.release();
  }
}

module.exports = { pool, initDb };
