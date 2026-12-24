const { createHash, randomBytes } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const SCAN_WINDOW = 10 * 60 * 1000;
const PARK_DURATION = 24 * 60 * 60 * 1000;
const digest = token => createHash('sha256').update(token).digest('hex');

function normalizePlate(input) {
  if (typeof input !== 'string' || input.length > 32) return null;
  const plate = input.trim().replace(/ +/g, ' ').replace(/ *- */g, '-');
  if (!/^[a-zA-ZäöüÄÖÜ0-9]+([ -][a-zA-ZäöüÄÖÜ0-9]+)*$/.test(plate)) return null;
  const compact = plate.replace(/[ -]/g, '');
  if (compact.length < 2 || compact.length > 10 || !/\d/.test(compact)) return null;
  return plate.toUpperCase();
}

function openParking(filename, now = Date.now) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS passes (
      digest TEXT PRIMARY KEY NOT NULL,
      deadline INTEGER NOT NULL,
      plate TEXT,
      start INTEGER,
      end INTEGER
    ) STRICT;
  `);
  const insert = db.prepare('INSERT INTO passes (digest, deadline) VALUES (?, ?)');
  const clean = db.prepare('DELETE FROM passes WHERE start IS NULL AND deadline <= ?');
  const lookup = db.prepare('SELECT start, deadline FROM passes WHERE digest = ?');
  // Nur der erste gültige Schreibzugriff verwandelt die Einladung in eine Erlaubnis.
  const activate = db.prepare(`
    UPDATE passes SET plate = ?, start = ?, end = ?
    WHERE digest = ? AND start IS NULL AND deadline > ?
    RETURNING plate, start, end
  `);
  const history = db.prepare('SELECT plate, start, end FROM passes WHERE start IS NOT NULL ORDER BY start DESC, rowid DESC');

  return {
    issue() {
      const token = randomBytes(24).toString('base64url');
      const time = now();
      const deadline = time + SCAN_WINDOW;
      clean.run(time);
      insert.run(digest(token), deadline);
      return { token, deadline };
    },
    status(token) {
      const row = lookup.get(digest(token));
      if (!row) return 'invalid';
      if (row.start !== null) return 'used';
      return row.deadline > now() ? 'open' : 'expired';
    },
    redeem(token, input) {
      const plate = normalizePlate(input);
      if (!plate) return { error: 'plate' };
      const time = now();
      const permit = activate.get(plate, time, time + PARK_DURATION, digest(token), time);
      return permit ? { permit } : { error: this.status(token) };
    },
    list() {
      const time = now();
      return history.all().map(row => ({ ...row, active: row.end > time }));
    },
    close() { db.close(); }
  };
}

module.exports = { openParking, normalizePlate };
