-- Base de datos D1 de los pedidos y contactos del formulario.
CREATE TABLE IF NOT EXISTS envios (
  id         TEXT PRIMARY KEY,
  creado     TEXT NOT NULL,
  datos      TEXT NOT NULL,
  ip_hash    TEXT NOT NULL,
  pais       TEXT NOT NULL DEFAULT '',
  ciudad     TEXT NOT NULL DEFAULT '',
  reenviado  INTEGER NOT NULL DEFAULT 0,
  estado     TEXT NOT NULL DEFAULT 'nuevo'
);
CREATE INDEX IF NOT EXISTS idx_envios_ip ON envios (ip_hash, creado);
CREATE INDEX IF NOT EXISTS idx_envios_pendientes ON envios (reenviado, creado);
CREATE TABLE IF NOT EXISTS intentos_admin (
  ip_hash TEXT NOT NULL,
  creado  TEXT NOT NULL
);
