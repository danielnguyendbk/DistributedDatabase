const express = require('express');
const router = express.Router();
const { getConflicts } = require('../services/conflict');

// GET /conflicts
router.get('/', async (req, res) => {
  try {
    const conflicts = await getConflicts();
    res.json(conflicts);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
