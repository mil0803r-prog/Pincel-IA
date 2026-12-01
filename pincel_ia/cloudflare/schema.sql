-- Base de datos D1 de los envíos del formulario.
CREATE TABLE IF NOT EXISTS envios (
  id         TEXT PRIMARY KEY,
  creado     TEXT NOT NULL,
  datos      TEXT NOT NULL,
  ip_hash    TEXT NOT NULL,
  pais       TEXT NOT NULL DEFAULT '',
  ciudad     TEXT NOT NULL DEFAULT '',
  reenviado  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_envios_ip ON envios (ip_hash, creado);
CREATE INDEX IF NOT EXISTS idx_envios_pendientes ON envios (reenviado, creado);
