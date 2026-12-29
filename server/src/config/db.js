require('dotenv').config();
const sql = require('mssql');
let pool;
async function query(text, params = {}) {
  pool ??= sql.connect({
    server: process.env.DB_SERVER,
    port: Number(process.env.DB_PORT) || 1433,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    options: {
      encrypt: process.env.DB_ENCRYPT === 'true',
      trustServerCertificate: process.env.DB_TRUST_CERT !== 'false',
    },
  }).catch((e) => { pool = undefined; throw e; });
  const request = (await pool).request();
  for (const [k, v] of Object.entries(params)) request.input(k, v);
  return (await request.query(text)).recordset || [];
}
module.exports = { query };
