
-- =====================================================
-- 1. MEMBUAT DATABASE
-- =====================================================

CREATE DATABASE IF NOT EXISTS db_auth
CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE DATABASE IF NOT EXISTS db_transaction
CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE DATABASE IF NOT EXISTS db_worker
CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE DATABASE IF NOT EXISTS db_broker
CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;


-- =====================================================
-- 2. MEMBUAT TABEL BROKER ANTREAN
-- =====================================================

CREATE TABLE IF NOT EXISTS db_broker.jobs (
    id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    queue        VARCHAR(255) NOT NULL,
    payload      LONGTEXT NOT NULL,
    attempts     TINYINT UNSIGNED NOT NULL,
    reserved_at  INT UNSIGNED NULL,
    available_at INT UNSIGNED NOT NULL,
    created_at   INT UNSIGNED NOT NULL,
    INDEX idx_jobs_queue (queue)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS db_broker.failed_jobs (
    id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    uuid       VARCHAR(255) NOT NULL UNIQUE,
    connection TEXT NOT NULL,
    queue      TEXT NOT NULL,
    payload    LONGTEXT NOT NULL,
    exception  LONGTEXT NOT NULL,
    failed_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;


-- =====================================================
-- 3. MEMBUAT USER DATABASE
-- =====================================================

-- User untuk localhost dan jaringan LAN

CREATE USER IF NOT EXISTS 'svc_auth'@'%'
IDENTIFIED BY 'AuthPass_Electro2026!';

CREATE USER IF NOT EXISTS 'svc_tx'@'%'
IDENTIFIED BY 'TxPass_Electro2026!';

CREATE USER IF NOT EXISTS 'svc_tx_broker'@'%'
IDENTIFIED BY 'TxBrokerPass_2026!';

CREATE USER IF NOT EXISTS 'svc_worker'@'%'
IDENTIFIED BY 'WorkerPass_Electro2026!';

CREATE USER IF NOT EXISTS 'svc_worker_broker'@'%'
IDENTIFIED BY 'WorkerBrokerPass_2026!';


CREATE USER IF NOT EXISTS 'svc_auth'@'localhost'
IDENTIFIED BY 'AuthPass_Electro2026!';

CREATE USER IF NOT EXISTS 'svc_tx'@'localhost'
IDENTIFIED BY 'TxPass_Electro2026!';

CREATE USER IF NOT EXISTS 'svc_tx_broker'@'localhost'
IDENTIFIED BY 'TxBrokerPass_2026!';

CREATE USER IF NOT EXISTS 'svc_worker'@'localhost'
IDENTIFIED BY 'WorkerPass_Electro2026!';

CREATE USER IF NOT EXISTS 'svc_worker_broker'@'localhost'
IDENTIFIED BY 'WorkerBrokerPass_2026!';


-- =====================================================
-- 4. MEMBERIKAN HAK AKSES DATABASE
-- =====================================================

-- Auth Service
GRANT SELECT, INSERT, UPDATE, DELETE,
CREATE, ALTER, INDEX, DROP, REFERENCES
ON db_auth.*
TO 'svc_auth'@'%', 'svc_auth'@'localhost';


-- Transaction Service
GRANT SELECT, INSERT, UPDATE, DELETE,
CREATE, ALTER, INDEX, DROP, REFERENCES
ON db_transaction.*
TO 'svc_tx'@'%', 'svc_tx'@'localhost';


-- Transaction Service hanya dapat mengakses
-- tabel jobs pada database broker
GRANT SELECT, INSERT
ON db_broker.jobs
TO 'svc_tx_broker'@'%', 'svc_tx_broker'@'localhost';


-- Worker Service
GRANT SELECT, INSERT, UPDATE, DELETE,
CREATE, ALTER, INDEX, DROP, REFERENCES
ON db_worker.*
TO 'svc_worker'@'%', 'svc_worker'@'localhost';


-- Worker Service untuk mengelola antrean
GRANT SELECT, INSERT, UPDATE, DELETE,
CREATE, ALTER, INDEX, DROP
ON db_broker.*
TO 'svc_worker_broker'@'%', 'svc_worker_broker'@'localhost';


-- =====================================================
-- 5. MEMPERBARUI HAK AKSES
-- =====================================================

FLUSH PRIVILEGES;
