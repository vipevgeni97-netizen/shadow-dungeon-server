cat > /root/shadow-dungeon/db.js <<'EOF'
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30000
});

pool.on('error', (err) => console.error('❌ PG pool error:', err.message));

function makeBuilder(table) {
  const state = { action: null, payload: null, filters: [], order: null, limit: null, selectCols: '*', single: false };

  const builder = {
    select(cols = '*') { state.action = 'select'; state.selectCols = cols; return builder; },
    insert(rows)       { state.action = 'insert'; state.payload = Array.isArray(rows) ? rows : [rows]; return builder; },
    update(row)        { state.action = 'update'; state.payload = row; return builder; },
    upsert(row)        { state.action = 'upsert'; state.payload = Array.isArray(row) ? row : [row]; return builder; },
    delete()           { state.action = 'delete'; return builder; },
    eq(col, val)       { state.filters.push({ col, val, op: 'eq' }); return builder; },
    gt(col, val)       { state.filters.push({ col, val, op: 'gt' }); return builder; },
    lt(col, val)       { state.filters.push({ col, val, op: 'lt' }); return builder; },
    in(col, val)       { state.filters.push({ col, val, op: 'in' }); return builder; },
    order(col, opts = {}) { state.order = { col, asc: opts.ascending !== false }; return builder; },
    limit(n)           { state.limit = n; return builder; },
    single()           { state.single = true; return builder; },
    then(resolve, reject) { return execute().then(resolve, reject); }
  };

  async function execute() {
    const { action, payload, filters, order, limit, single, selectCols } = state;
    try {
      if (action === 'select') {
        let sql = `SELECT ${selectCols} FROM "${table}"`;
        let values = [];
        if (filters.length) {
          const parts = [];
          for (const f of filters) {
            values.push(f.val);
            const ph = `$${values.length}`;
            if (f.op === 'eq') parts.push(`"${f.col}" = ${ph}`);
            else if (f.op === 'gt') parts.push(`"${f.col}" > ${ph}`);
            else if (f.op === 'lt') parts.push(`"${f.col}" < ${ph}`);
            else if (f.op === 'in') parts.push(`"${f.col}" = ANY(${ph})`);
          }
          sql += ' WHERE ' + parts.join(' AND ');
        }
        if (order) sql += ` ORDER BY "${order.col}" ${order.asc ? 'ASC' : 'DESC'}`;
        if (limit) sql += ` LIMIT ${Number(limit)}`;
        const res = await pool.query(sql, values);
        if (single) {
          if (res.rows.length !== 1) return { data: null, error: { message: 'single row expected' } };
          return { data: res.rows[0], error: null };
        }
        return { data: res.rows, error: null };
      }

      if (action === 'insert') {
        const rows = payload;
        if (!rows.length) return { data: null, error: null };
        const cols = Object.keys(rows[0]);
        const values = [];
        const phRows = rows.map(r => {
          const phs = cols.map(c => { values.push(r[c]); return `$${values.length}`; });
          return `(${phs.join(',')})`;
        });
        const sql = `INSERT INTO "${table}" (${cols.map(c => `"${c}"`).join(',')}) VALUES ${phRows.join(',')} RETURNING *`;
        const res = await pool.query(sql, values);
        return { data: res.rows, error: null };
      }

      if (action === 'upsert') {
        const rows = payload;
        if (!rows.length) return { data: null, error: null };
        const cols = Object.keys(rows[0]);
        const values = [];
        const phRows = rows.map(r => {
          const phs = cols.map(c => { values.push(r[c]); return `$${values.length}`; });
          return `(${phs.join(',')})`;
        });
        const conflictCols = cols.includes('id') ? ['id'] : (cols.includes('char_id') ? ['char_id'] : [cols[0]]);
        const updateCols = cols.filter(c => !conflictCols.includes(c));
        const sql = `INSERT INTO "${table}" (${cols.map(c => `"${c}"`).join(',')}) VALUES ${phRows.join(',')}
          ON CONFLICT (${conflictCols.map(c => `"${c}"`).join(',')})
          ${updateCols.length ? `DO UPDATE SET ${updateCols.map(c => `"${c}" = EXCLUDED."${c}"`).join(', ')}` : 'DO NOTHING'}
          RETURNING *`;
        const res = await pool.query(sql, values);
        return { data: res.rows, error: null };
      }

      if (action === 'update') {
        const cols = Object.keys(payload);
        const values = [];
        const setParts = cols.map(c => { values.push(payload[c]); return `"${c}" = $${values.length}`; });
        let sql = `UPDATE "${table}" SET ${setParts.join(', ')}`;
        if (filters.length) {
          const parts = [];
          for (const f of filters) { values.push(f.val); parts.push(`"${f.col}" = $${values.length}`); }
          sql += ' WHERE ' + parts.join(' AND ');
        }
        const res = await pool.query(sql, values);
        return { data: res.rows, error: null };
      }

      if (action === 'delete') {
        let sql = `DELETE FROM "${table}"`;
        let values = [];
        if (filters.length) {
          const parts = [];
          for (const f of filters) {
            values.push(f.val);
            const ph = `$${values.length}`;
            if (f.op === 'eq') parts.push(`"${f.col}" = ${ph}`);
            else if (f.op === 'gt') parts.push(`"${f.col}" > ${ph}`);
            else if (f.op === 'lt') parts.push(`"${f.col}" < ${ph}`);
          }
          sql += ' WHERE ' + parts.join(' AND ');
        }
        const res = await pool.query(sql, values);
        return { data: res.rows, error: null };
      }

      return { data: null, error: { message: 'unknown action' } };
    } catch (e) {
      console.error(`❌ DB error [${table}/${action}]:`, e.message);
      return { data: null, error: { message: e.message } };
    }
  }

  return builder;
}

module.exports = { from: (table) => makeBuilder(table), _pool: pool };
EOF