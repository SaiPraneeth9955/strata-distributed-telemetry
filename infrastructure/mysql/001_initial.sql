CREATE TABLE organizations (
  id VARCHAR(24) PRIMARY KEY, name VARCHAR(100) NOT NULL
);
CREATE TABLE facilities (
  org VARCHAR(24) NOT NULL, id VARCHAR(30) NOT NULL, name VARCHAR(100) NOT NULL,
  PRIMARY KEY (org,id), FOREIGN KEY (org) REFERENCES organizations(id)
);
CREATE TABLE users (
  id VARCHAR(36) PRIMARY KEY, org VARCHAR(24) NOT NULL, email VARCHAR(150) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL, password_hash VARCHAR(200) NOT NULL,
  role ENUM('admin','engineer','viewer') NOT NULL,
  UNIQUE KEY (org,id), FOREIGN KEY (org) REFERENCES organizations(id)
);
CREATE TABLE vehicles (
  org VARCHAR(24) NOT NULL, id VARCHAR(30) NOT NULL, facility VARCHAR(30) NOT NULL,
  zone VARCHAR(40) NOT NULL, name VARCHAR(100) NOT NULL, model VARCHAR(40) NOT NULL,
  baseline ENUM('healthy','degraded','offline','maintenance') NOT NULL,
  PRIMARY KEY (org,id), FOREIGN KEY (org,facility) REFERENCES facilities(org,id)
);
CREATE TABLE sessions (
  token_hash CHAR(64) PRIMARY KEY, user_id VARCHAR(36) NOT NULL, expires DATETIME(3) NOT NULL,
  INDEX (expires), FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE incidents (
  org VARCHAR(24) NOT NULL, id CHAR(36) NOT NULL, vehicle VARCHAR(30) NOT NULL,
  correlation_id VARCHAR(80) NOT NULL, source_id CHAR(36) NOT NULL, kind VARCHAR(40) NOT NULL,
  title VARCHAR(120) NOT NULL, severity ENUM('warning','critical') NOT NULL,
  status ENUM('OPEN','ACKNOWLEDGED','IN_PROGRESS','RESOLVED','REOPENED') NOT NULL,
  owner VARCHAR(36), version INT NOT NULL DEFAULT 1, evidence JSON NOT NULL,
  created DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (org,id), UNIQUE KEY (org,source_id,kind), INDEX (org,status,updated),
  INDEX (org,vehicle,kind,created), INDEX (org,correlation_id),
  FOREIGN KEY (org,vehicle) REFERENCES vehicles(org,id), FOREIGN KEY (org,owner) REFERENCES users(org,id)
);
CREATE TABLE incident_audit (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, org VARCHAR(24) NOT NULL, incident CHAR(36) NOT NULL,
  actor VARCHAR(36), action VARCHAR(32) NOT NULL, details JSON NOT NULL,
  occurred DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX (org,incident,id), FOREIGN KEY (org,incident) REFERENCES incidents(org,id),
  FOREIGN KEY (org,actor) REFERENCES users(org,id)
);
CREATE TABLE inbox (
  event_id CHAR(36) PRIMARY KEY, received DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE TABLE outbox (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, org VARCHAR(24) NOT NULL, vehicle VARCHAR(30) NOT NULL,
  topic VARCHAR(48) NOT NULL, payload JSON NOT NULL,
  created DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), sent DATETIME(3),
  INDEX (sent,id)
);
CREATE TABLE notifications (
  org VARCHAR(24) NOT NULL, incident CHAR(36) NOT NULL, delivery_key VARCHAR(80) PRIMARY KEY,
  channel VARCHAR(25) NOT NULL, delivered DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX (org,incident,delivered), FOREIGN KEY (org,incident) REFERENCES incidents(org,id)
);
