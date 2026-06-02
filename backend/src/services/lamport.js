const { pool } = require('../db');

async function tick(client) {
  const result = await client.query(`
    UPDATE lamport_clock
    SET clock_value = clock_value + 1
    WHERE id = 1
    RETURNING clock_value
  `);
  return result.rows[0].clock_value;
}

async function update(client, remoteLamport) {
  const result = await client.query(`
    UPDATE lamport_clock
    SET clock_value = GREATEST(clock_value, $1) + 1
    WHERE id = 1
    RETURNING clock_value
  `, [remoteLamport]);
  return result.rows[0].clock_value;
}

async function getCurrent() {
  const result = await pool.query('SELECT clock_value FROM lamport_clock WHERE id = 1');
  return result.rows[0]?.clock_value || 0;
}

module.exports = { tick, update, getCurrent };
