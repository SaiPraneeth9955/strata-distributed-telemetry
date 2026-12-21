import type { Pool } from 'mysql2/promise';

/** Additive upgrade for initialized volumes. The legacy session table is retained. */
export async function upgradeSchema(sql: Pool) {
  await sql.execute(`CREATE TABLE IF NOT EXISTS account_settings (
    user_id VARCHAR(36) PRIMARY KEY, enabled BOOLEAN NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id)
  )`);
  await sql.execute(`CREATE TABLE IF NOT EXISTS auth_sessions (
    id CHAR(36) PRIMARY KEY, token_hash CHAR(64) NOT NULL UNIQUE, user_id VARCHAR(36) NOT NULL,
    expires DATETIME(3) NOT NULL, INDEX (expires), FOREIGN KEY (user_id) REFERENCES users(id)
  )`);
  await sql.execute(`CREATE TABLE IF NOT EXISTS account_audit (
    id BIGINT AUTO_INCREMENT PRIMARY KEY, org VARCHAR(24) NOT NULL, actor VARCHAR(36) NOT NULL, target VARCHAR(36) NOT NULL,
    details JSON NOT NULL, occurred DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), INDEX (org,id),
    FOREIGN KEY (org,actor) REFERENCES users(org,id), FOREIGN KEY (org,target) REFERENCES users(org,id)
  )`);
}
