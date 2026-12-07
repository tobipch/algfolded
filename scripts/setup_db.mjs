// Creates (or upgrades) the Algfolded tables on the Hostpoint MariaDB.
// Usage: set MYSQL_* env vars (see .env.example), then `node scripts/setup_db.mjs`.
import mysql from 'mysql2/promise'

const statements = [
  `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    wca_account_id INT NOT NULL UNIQUE,
    wca_id VARCHAR(16) NULL,
    wca_name VARCHAR(255) NOT NULL,
    wca_avatar_url VARCHAR(512) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  ) CHARACTER SET utf8mb4`,

  `CREATE TABLE IF NOT EXISTS user_sessions (
    token CHAR(64) PRIMARY KEY,
    user_id INT NOT NULL,
    expires_at DATETIME NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_sessions_user (user_id),
    CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) CHARACTER SET utf8mb4`,

  `CREATE TABLE IF NOT EXISTS solves (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    client_id VARCHAR(36) NOT NULL,
    algset VARCHAR(32) NOT NULL,
    case_key VARCHAR(64) NOT NULL,
    ms INT NOT NULL,
    scramble VARCHAR(255) NULL,
    alg_used VARCHAR(255) NULL,
    source VARCHAR(16) NOT NULL DEFAULT 'timer',
    solved_at DATETIME NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_solves_user_client (user_id, client_id),
    INDEX idx_solves_user_set_case (user_id, algset, case_key),
    CONSTRAINT fk_solves_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) CHARACTER SET utf8mb4`,

  // Named case selections. The name is the identity of a preset, so it is
  // compared byte-exactly (utf8mb4_bin) — the starred preset's name is an emoji
  // and "Test"/"test" must stay two presets, as they are in localStorage.
  `CREATE TABLE IF NOT EXISTS user_presets (
    user_id INT NOT NULL,
    algset VARCHAR(32) NOT NULL,
    name VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    case_keys MEDIUMTEXT NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, algset, name),
    CONSTRAINT fk_presets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) CHARACTER SET utf8mb4`,

  // Finished flow runs, one series per algset. `at_ms` is when the run
  // finished (epoch ms) and is the run's identity, so the same run uploaded
  // from two devices is one row. `selection` is the fingerprint of the cases
  // the run drew from — empty on runs stored before the series was split per
  // selection, which is why it has a default rather than being NOT NULL alone.
  `CREATE TABLE IF NOT EXISTS flow_runs (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    algset VARCHAR(32) NOT NULL,
    at_ms BIGINT NOT NULL,
    selection VARCHAR(32) NOT NULL DEFAULT '',
    pages SMALLINT UNSIGNED NOT NULL,
    cases SMALLINT UNSIGNED NOT NULL,
    ms INT UNSIGNED NOT NULL,
    exec_ms INT UNSIGNED NOT NULL DEFAULT 0,
    pause_ms INT UNSIGNED NOT NULL DEFAULT 0,
    recovery_ms INT UNSIGNED NOT NULL DEFAULT 0,
    moves INT UNSIGNED NOT NULL DEFAULT 0,
    first_try SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_flow_runs_user_at (user_id, algset, at_ms),
    INDEX idx_flow_runs_user_set (user_id, algset),
    CONSTRAINT fk_flow_runs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) CHARACTER SET utf8mb4`,

  // Smart-cube timing split (recall / execution). Added after the table went
  // live, so as nullable columns: existing rows and timer solves stay NULL
  // and older clients keep inserting without them.
  `ALTER TABLE solves ADD COLUMN IF NOT EXISTS recall_ms INT UNSIGNED NULL`,
  `ALTER TABLE solves ADD COLUMN IF NOT EXISTS exec_ms INT UNSIGNED NULL`,
  `ALTER TABLE solves ADD COLUMN IF NOT EXISTS moves SMALLINT UNSIGNED NULL`,
  `ALTER TABLE solves ADD COLUMN IF NOT EXISTS max_pause_ms INT UNSIGNED NULL`,

  `CREATE TABLE IF NOT EXISTS user_case_algs (
    user_id INT NOT NULL,
    algset VARCHAR(32) NOT NULL,
    case_key VARCHAR(64) NOT NULL,
    alg VARCHAR(255) NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, algset, case_key),
    CONSTRAINT fk_case_algs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) CHARACTER SET utf8mb4`,
]

const main = async () => {
  const host = process.env.MYSQL_HOST
  if (!host) {
    console.error('MYSQL_HOST is not set — see .env.example')
    process.exit(1)
  }
  const conn = await mysql.createConnection({
    host,
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
    port: Number(process.env.MYSQL_PORT || 3306), // `||`: an empty env var must not become port 0
    charset: 'utf8mb4',
    ssl: { rejectUnauthorized: false },
  })
  for (const sql of statements) {
    const table = sql.match(/EXISTS (\w+)/)?.[1]
    await conn.query(sql)
    console.log(`ok: ${table}`)
  }
  await conn.end()
  console.log('Database setup complete.')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
