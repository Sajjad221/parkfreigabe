const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { openParking, normalizePlate } = require('../parking');

function demo(t) {
  let time = Date.UTC(2026, 2, 28, 12);
  const parking = openParking(':memory:', () => time);
  t.after(() => parking.close());
  return { parking, advance(ms) { time += ms; } };
}

test('Kennzeichen werden vereinheitlicht und auf Plausibilität geprüft', () => {
  assert.equal(normalizePlate('  mü - ab   12e '), 'MÜ-AB 12E');
  for (const bad of [null, 123, '', '!!', 'abc', '1', 'B--1', 'B1234567890', '<script>1']) {
    assert.equal(normalizePlate(bad), null);
  }
});

test('Vorschau und Eingabefehler verbrauchen den Code nicht', t => {
  const { parking } = demo(t);
  const { token, pin } = parking.issue();
  assert.equal(parking.status(token), 'open');
  assert.equal(parking.redeem(token, '').error, 'plate');
  assert.equal(parking.redeem(token, 'B-AB 123', pin).permit.plate, 'B-AB 123');
  assert.equal(parking.redeem(token, 'B-XY 555').error, 'used');
  assert.equal(parking.list().length, 1);
});

test('Unbekannter und exakt zehn Minuten alter Code werden abgelehnt', t => {
  const { parking, advance } = demo(t);
  const { token, pin } = parking.issue();
  assert.equal(parking.redeem('unbekannt', 'B 11').error, 'invalid');
  advance(600000);
  assert.equal(parking.redeem(token, 'B 11', pin).error, 'expired');
  assert.deepEqual(parking.list(), []);
});

test('24 echte Stunden ab Bestätigung, auch bei Sommerzeitwechsel', t => {
  const { parking, advance } = demo(t);
  const { token, pin, deadline } = parking.issue();
  advance(599999);
  const { permit } = parking.redeem(token, 'B 12', pin);
  assert.equal(permit.start, deadline - 1);
  assert.equal(permit.end - permit.start, 86400000);
  advance(86399999);
  assert.equal(parking.list()[0].active, true);
  advance(1);
  assert.equal(parking.list()[0].active, false);
});

test('Erlaubnis und Einmalsperre bleiben nach Neustart erhalten', t => {
  const dir = mkdtempSync(join(__dirname, 'park-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'test.sqlite');
  const first = openParking(file);
  const { token, pin } = first.issue();
  first.redeem(token, 'B 12', pin);
  first.close();
  const second = openParking(file);
  assert.equal(second.list()[0].plate, 'B 12');
  assert.equal(second.status(token), 'used');
  second.close();
});

const wrongPin = pin => pin === '000000' ? '000001' : '000000';

test('Vier falsche PINs erlauben noch genau einen erfolgreichen Versuch', t => {
  const { parking } = demo(t);
  const { token, pin } = parking.issue();
  assert.match(pin, /^[0-9]{6}$/);
  for (let remaining = 4; remaining >= 1; remaining--) {
    assert.deepEqual(parking.redeem(token, 'B 12', wrongPin(pin)), { error: 'pin', remaining });
  }
  assert.equal(parking.redeem(token, 'B 12', pin).permit.plate, 'B 12');
  assert.equal(parking.redeem(token, 'B 12', pin).error, 'used');
});

test('Sperre hält über Neustarts und ist auf die betroffene Einladung begrenzt', t => {
  const dir = mkdtempSync(join(__dirname, 'park-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'test.sqlite');
  let parking = openParking(file);
  const { token, pin } = parking.issue();
  const next = parking.issue();
  for (let n = 0; n < 4; n++) parking.redeem(token, 'B 12', wrongPin(pin));
  parking.close();
  parking = openParking(file);
  assert.equal(parking.redeem(token, 'B 12', wrongPin(pin)).error, 'locked');
  parking.close();
  parking = openParking(file);
  assert.equal(parking.status(token), 'locked');
  assert.equal(parking.redeem(token, 'B 12', pin).error, 'locked');
  assert.deepEqual(parking.list(), []);
  assert.equal(parking.redeem(next.token, 'B 12', next.pin).permit.plate, 'B 12');
  parking.close();
});

test('Migration behält bestehende Freigaben und sperrt alte Links ohne PIN', t => {
  const { DatabaseSync } = require('node:sqlite');
  const { createHash } = require('node:crypto');
  const dir = mkdtempSync(join(__dirname, 'park-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'old.sqlite');
  const old = new DatabaseSync(file);
  old.exec('CREATE TABLE passes(digest TEXT PRIMARY KEY, deadline INTEGER, plate TEXT, start INTEGER, end INTEGER) STRICT');
  const insert = old.prepare('INSERT INTO passes VALUES(?, ?, ?, ?, ?)');
  insert.run(createHash('sha256').update('alt').digest('hex'), 50000, null, null, null);
  insert.run('used', 50000, 'B 11', 100, 100000);
  old.close();
  const parking = openParking(file, () => 1000);
  assert.equal(parking.list()[0].active, true);
  assert.equal(parking.status('alt'), 'locked');
  const { token, pin } = parking.issue();
  const db = new DatabaseSync(file);
  const row = db.prepare('SELECT * FROM passes WHERE start IS NULL AND pin_hash IS NOT NULL').get();
  assert.equal(row.pin_hash.length, 32);
  assert.notEqual(row.digest, token);
  assert.ok(parking.redeem(token, 'B 43', pin).permit);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM passes WHERE pin_hash IS NOT NULL').get().n, 0);
  db.close();
  parking.close();
});
