const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

// DB connection: defaults use GamesvcUser / GamePwd and database quizui
const pool = new Pool({
  user: process.env.PGUSER || 'GamesvcUser',
  password: process.env.PGPASSWORD || 'GamePwd',
  host: process.env.PGHOST || 'localhost',
  port: process.env.PGPORT ? parseInt(process.env.PGPORT, 10) : 5432,
  database: process.env.PGDATABASE || 'quizui',
  max: 10,
});

const app = express();
app.use(cors());
app.use(express.json());

// Programmatically generate a minimal OpenAPI spec from the `tables` object
function inferType(col) {
  if (col === 'id' || col.endsWith('_id') || col === 'position') return 'integer';
  if (col === 'is_correct') return 'boolean';
  return 'string';
}

function buildOpenApiSpec(tables) {
  const components = { schemas: {} };
  const paths = {};

  for (const [name, cfg] of Object.entries(tables)) {
    const pk = cfg.pk || 'id';
    const cols = cfg.cols || [];

    // Schema
    const props = {};
    for (const c of cols) {
      props[c] = { type: inferType(c) };
    }
    components.schemas[`${name.slice(0, -1) || name}`] = { type: 'object', properties: props };

    // Collection path
    paths[`/api/${name}`] = {
      get: {
        summary: `List ${name}`,
        responses: { '200': { description: 'OK', content: { 'application/json': { schema: { type: 'array', items: { $ref: `#/components/schemas/${name.slice(0, -1) || name}` } } } } } }
      },
      post: {
        summary: `Create ${name.slice(0, -1) || name}`,
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: `#/components/schemas/${name.slice(0, -1) || name}` } } } },
        responses: { '201': { description: 'Created' } }
      }
    };

    // Item path
    paths[`/api/${name}/{${pk}}`] = {
      parameters: [{ name: pk, in: 'path', required: true, schema: { type: 'string' } }],
      get: { summary: `Get ${name.slice(0, -1) || name} by id`, responses: { '200': { description: 'OK' } } },
      put: { summary: `Update ${name.slice(0, -1) || name}`, requestBody: { required: true, content: { 'application/json': { schema: { $ref: `#/components/schemas/${name.slice(0, -1) || name}` } } } }, responses: { '200': { description: 'Updated' } } },
      delete: { summary: `Delete ${name.slice(0, -1) || name}`, responses: { '200': { description: 'Deleted' } } }
    };
  }

  return {
    openapi: '3.0.0',
    info: { title: 'QuizUi API', version: '1.0.0', description: 'Auto-generated docs' },
    servers: [{ url: process.env.API_URL || `http://localhost:${process.env.API_PORT || 4000}` }],
    components,
    paths
  };
}

// note: OpenAPI spec will be generated after `tables` is defined below

const tables = {
  competitions: { pk: 'id', cols: ['id','title','description'] },
  teams: { pk: 'id', cols: ['competition_id','name'] },
  participants: { pk: 'id', cols: ['competition_id','team_id','display_name'] },
  categories: { pk: 'id', cols: ['id','title','description'] },
  questions: { pk: 'id', cols: ['category_id','text','image_url','position'] },
  options: { pk: 'id', cols: ['question_id','label','text','is_correct'] },
  submissions: { pk: 'id', cols: ['participant_id','question_id','option_id','remaining_seconds'] },
  admins: { pk: 'id', cols: ['username','password_hash'] },
  uploads: { pk: 'id', cols: ['filename','uploader'] },
};

// Build and mount OpenAPI spec now that `tables` exists
const openapiSpec = buildOpenApiSpec(tables);
try {
  const swaggerUi = require('swagger-ui-express');
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openapiSpec));
} catch (err) {
  console.warn('swagger-ui-express not installed; run `npm install swagger-ui-express` to enable /api-docs');
}

function registerCrud(tableName, config) {
  const base = `/api/${tableName}`;
  const pk = config.pk || 'id';
  const allowed = config.cols;

  // List (with optional query filters)
  app.get(base, async (req, res) => {
    try {
      const whereClauses = [];
      const values = [];
      let idx = 1;
      for (const q of Object.keys(req.query)) {
        if (allowed.includes(q)) {
          whereClauses.push(`${q} = $${idx}`);
          values.push(req.query[q]);
          idx++;
        }
      }
      const where = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';
      const sql = `SELECT * FROM ${tableName} ${where} ORDER BY ${pk} LIMIT 100`;
      const { rows } = await pool.query(sql, values);
      res.json(rows);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: err.message });
    }
  });

  // Get by id
  app.get(`${base}/:${pk}`, async (req, res) => {
    try {
      const id = req.params[pk];
      const { rows } = await pool.query(`SELECT * FROM ${tableName} WHERE ${pk} = $1 LIMIT 1`, [id]);
      if (rows.length === 0) return res.status(404).json({ error: 'Not found' });
      res.json(rows[0]);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: err.message });
    }
  });

  // Create
  if (tableName === 'questions') {
    // Special-case: insert question and associated options in transactions
    app.post(base, async (req, res) => {
      const client = await pool.connect();
      try {
        const payload = req.body || {};
        // extract only allowed question columns
        const keys = Object.keys(payload).filter(k => allowed.includes(k));
        if (keys.length === 0) return res.status(400).json({ error: 'No valid fields to insert' });

        await client.query('BEGIN');
        const cols = keys.join(', ');
        const params = keys.map((_, i) => `$${i+1}`).join(', ');
        const values = keys.map(k => payload[k]);
        const insertQ = `INSERT INTO ${tableName} (${cols}) VALUES (${params}) RETURNING *`;
        const { rows } = await client.query(insertQ, values);
        const question = rows[0];

        // insert options if provided
        if (payload.options && Array.isArray(payload.options) && question && question.id) {
          for (const opt of payload.options) {
            const label = opt.label || null;
            const text = opt.text || null;
            const is_correct = opt.is_correct ? true : false;
            await client.query('INSERT INTO options (question_id,label,text,is_correct) VALUES ($1,$2,$3,$4)', [question.id, label, text, is_correct]);
          }
          const { rows: optionRows } = await client.query('SELECT * FROM options WHERE question_id = $1 ORDER BY id', [question.id]);
          question.options = optionRows;
        }

        await client.query('COMMIT');
        res.status(201).json(question);
      } catch (err) {
        await client.query('ROLLBACK');
        console.error(err);
        res.status(500).json({ error: err.message });
      } finally {
        client.release();
      }
    });
  } else {
    app.post(base, async (req, res) => {
      try {
        const payload = req.body || {};
        const keys = Object.keys(payload).filter(k => allowed.includes(k));
        if (keys.length === 0) return res.status(400).json({ error: 'No valid fields to insert' });
        const cols = keys.join(', ');
        const params = keys.map((_, i) => `$${i+1}`).join(', ');
        const values = keys.map(k => payload[k]);
        const { rows } = await pool.query(`INSERT INTO ${tableName} (${cols}) VALUES (${params}) RETURNING *`, values);
        res.status(201).json(rows[0]);
      } catch (err) {
        console.error(err);
        res.status(500).json({ error: err.message });
      }
    });
  }

  // Update
  app.put(`${base}/:${pk}`, async (req, res) => {
    try {
      const id = req.params[pk];
      const payload = req.body || {};
      const keys = Object.keys(payload).filter(k => allowed.includes(k));
      if (keys.length === 0) return res.status(400).json({ error: 'No valid fields to update' });
      const sets = keys.map((k, i) => `${k} = $${i+1}`).join(', ');
      const values = keys.map(k => payload[k]);
      values.push(id);
      const sql = `UPDATE ${tableName} SET ${sets} WHERE ${pk} = $${values.length} RETURNING *`;
      const { rows } = await pool.query(sql, values);
      if (rows.length === 0) return res.status(404).json({ error: 'Not found' });
      res.json(rows[0]);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: err.message });
    }
  });

  // Delete
  app.delete(`${base}/:${pk}`, async (req, res) => {
    try {
      const id = req.params[pk];
      const { rowCount } = await pool.query(`DELETE FROM ${tableName} WHERE ${pk} = $1`, [id]);
      if (rowCount === 0) return res.status(404).json({ error: 'Not found' });
      res.json({ deleted: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: err.message });
    }
  });
}

// Register all tables
for (const [t, cfg] of Object.entries(tables)) {
  registerCrud(t, cfg);
}

// Additional admin helpers: clear submissions by question or by competition
app.post('/api/submissions/clearQuestion', async (req, res) => {
  try {
    const { question_id } = req.body || {};
    if (!question_id) return res.status(400).json({ error: 'question_id required' });
    const { rowCount } = await pool.query('DELETE FROM submissions WHERE question_id = $1', [question_id]);
    res.json({ deleted: rowCount });
  } catch (err) {
    console.error('clearQuestion error', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/submissions/clearCompetition', async (req, res) => {
  try {
    const { competition_id } = req.body || {};
    if (!competition_id) return res.status(400).json({ error: 'competition_id required' });
    // delete submissions for participants that belong to the competition
    const { rowCount } = await pool.query('DELETE FROM submissions USING participants WHERE submissions.participant_id = participants.id AND participants.competition_id = $1', [competition_id]);
    res.json({ deleted: rowCount });
  } catch (err) {
    console.error('clearCompetition error', err);
    res.status(500).json({ error: err.message });
  }
});

// Submission counts
app.get('/api/submissions/countByQuestion', async (req, res) => {
  try {
    const qid = req.query.question_id;
    if (!qid) return res.status(400).json({ error: 'question_id required' });
    const { rows } = await pool.query('SELECT count(*)::int AS count FROM submissions WHERE question_id = $1', [qid]);
    res.json(rows[0] || { count: 0 });
  } catch (err) {
    console.error('countByQuestion error', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/submissions/countByCompetition', async (req, res) => {
  try {
    const cid = req.query.competition_id;
    if (!cid) return res.status(400).json({ error: 'competition_id required' });
    const { rows } = await pool.query('SELECT count(s.*)::int AS count FROM submissions s JOIN participants p ON s.participant_id = p.id WHERE p.competition_id = $1', [cid]);
    res.json(rows[0] || { count: 0 });
  } catch (err) {
    console.error('countByCompetition error', err);
    res.status(500).json({ error: err.message });
  }
});

// Health
app.get('/api/health', (req, res) => res.json({ ok: true }));

// Scores: compute participant and team scores for a competition
app.get('/api/scores/competition', async (req, res) => {
  try {
    const cid = req.query.competition_id;
    if (!cid) return res.status(400).json({ error: 'competition_id required' });

    // Participant total scores (sum of remaining_seconds for correct answers)
    const participantSql = `
      SELECT p.id AS participant_id, p.display_name, p.team_id, t.name AS team_name,
        COALESCE(SUM(CASE WHEN o.is_correct THEN COALESCE(s.remaining_seconds,0) ELSE 0 END),0) AS total_score,
        COALESCE(COUNT(s.id),0) AS answered_count
      FROM participants p
      LEFT JOIN teams t ON p.team_id = t.id
      LEFT JOIN submissions s ON s.participant_id = p.id
      LEFT JOIN options o ON s.option_id = o.id
      WHERE p.competition_id = $1
      GROUP BY p.id, p.display_name, p.team_id, t.name
      ORDER BY total_score DESC, p.display_name
    `;
    const pRes = await pool.query(participantSql, [cid]);

    // Team aggregates
    const teamSql = `
      SELECT p.team_id, t.name AS team_name,
        COALESCE(SUM(CASE WHEN o.is_correct THEN COALESCE(s.remaining_seconds,0) ELSE 0 END),0)::int AS sum_score,
        COALESCE(AVG(CASE WHEN o.is_correct THEN COALESCE(s.remaining_seconds,0) ELSE 0 END),0)::numeric(10,2) AS avg_score,
        COALESCE(MAX(CASE WHEN o.is_correct THEN COALESCE(s.remaining_seconds,0) ELSE 0 END),0)::int AS max_score,
        COALESCE(SUM(CASE WHEN s.id IS NOT NULL THEN 1 ELSE 0 END),0)::int AS answered_count
      FROM participants p
      LEFT JOIN teams t ON p.team_id = t.id
      LEFT JOIN submissions s ON s.participant_id = p.id
      LEFT JOIN options o ON s.option_id = o.id
      WHERE p.competition_id = $1
      GROUP BY p.team_id, t.name
      ORDER BY sum_score DESC NULLS LAST
    `;
    const tRes = await pool.query(teamSql, [cid]);

    res.json({ competition_id: cid, teams: tRes.rows || [], participants: pRes.rows || [] });
  } catch (err) {
    console.error('scores error', err);
    res.status(500).json({ error: err.message });
  }
});

const port = process.env.API_PORT || 4000;
app.listen(port, () => console.log(`API server listening on port ${port}`));
