const { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const MAX_FAILURES = 5;
// Der zufällige Token dient pro Einladung als individueller Salt.
const pinHash = (pin, token) => scryptSync(pin, token, 32);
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
  // Bestehende Erlaubnisse bleiben gültig. Alte Links ohne PIN werden gesperrt.
  if (!db.prepare('PRAGMA table_info(passes)').all().some(col => col.name === 'pin_hash')) {
    db.exec(`
      BEGIN IMMEDIATE;
      ALTER TABLE passes ADD COLUMN pin_hash BLOB;
      ALTER TABLE passes ADD COLUMN failures INTEGER NOT NULL DEFAULT 0;
      COMMIT;
    `);
  }
  const insert = db.prepare('INSERT INTO passes (digest, deadline, pin_hash) VALUES (?, ?, ?)');
  const clean = db.prepare('DELETE FROM passes WHERE start IS NULL AND deadline <= ?');
  const lookup = db.prepare('SELECT start, deadline, pin_hash, failures FROM passes WHERE digest = ?');
  const fail = db.prepare(`
    UPDATE passes SET failures = failures + 1,
      pin_hash = CASE WHEN failures + 1 >= ? THEN NULL ELSE pin_hash END
    WHERE digest = ?
  `);
  const activate = db.prepare(`
    UPDATE passes SET plate = ?, start = ?, end = ?, pin_hash = NULL
    WHERE digest = ? AND start IS NULL AND deadline > ? AND failures < ?
    RETURNING plate, start, end
  `);
  const history = db.prepare('SELECT plate, start, end FROM passes WHERE start IS NOT NULL ORDER BY start DESC, rowid DESC');

  function state(row) {
    if (!row) return 'invalid';
    if (row.start !== null) return 'used';
    if (row.deadline <= now()) return 'expired';
    if (row.failures >= MAX_FAILURES || !row.pin_hash) return 'locked';
    return 'open';
  }

  function verify(token, plate, pin) {
    const id = digest(token);
    const row = lookup.get(id);
    const status = state(row);
    if (status !== 'open') return { error: status };
    const correct = typeof pin === 'string' && /^\d{6}$/.test(pin) &&
      timingSafeEqual(pinHash(pin, token), row.pin_hash);
    const time = now();
    if (row.deadline <= time) return { error: 'expired' };
    if (!correct) {
      fail.run(MAX_FAILURES, id);
      const remaining = MAX_FAILURES - row.failures - 1;
      return remaining ? { error: 'pin', remaining } : { error: 'locked' };
    }
    const permit = activate.get(plate, time, time + PARK_DURATION, id, time, MAX_FAILURES);
    return { permit };
  }

  return {
    issue() {
      const token = randomBytes(24).toString('base64url');
      const pin = String(randomInt(1000000)).padStart(6, '0');
      const hash = pinHash(pin, token);
      const time = now();
      const deadline = time + SCAN_WINDOW;
      clean.run(time);
      insert.run(digest(token), deadline, hash);
      return { token, pin, deadline };
    },
    status(token) { return state(lookup.get(digest(token))); },
    redeem(token, input, pin) {
      const plate = normalizePlate(input);
      if (!plate) return { error: 'plate' };
      // Sperrprüfung, Fehlversuch oder Freigabe bilden eine einzige Transaktion.
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = verify(token, plate, pin);
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    list() {
      const time = now();
      return history.all().map(row => ({ ...row, active: row.end > time }));
    },
    close() { db.close(); }
  };
}

module.exports = { openParking, normalizePlate };
