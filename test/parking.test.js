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
  const { token } = parking.issue();
  assert.equal(parking.status(token), 'open');
  assert.equal(parking.redeem(token, '').error, 'plate');
  assert.equal(parking.redeem(token, 'B-AB 123').permit.plate, 'B-AB 123');
  assert.equal(parking.redeem(token, 'B-XY 555').error, 'used');
  assert.equal(parking.list().length, 1);
});

test('Unbekannter und exakt zehn Minuten alter Code werden abgelehnt', t => {
  const { parking, advance } = demo(t);
  const { token } = parking.issue();
  assert.equal(parking.redeem('unbekannt', 'B 11').error, 'invalid');
  advance(600000);
  assert.equal(parking.redeem(token, 'B 11').error, 'expired');
  assert.deepEqual(parking.list(), []);
});

test('24 echte Stunden ab Bestätigung, auch bei Sommerzeitwechsel', t => {
  const { parking, advance } = demo(t);
  const { token, deadline } = parking.issue();
  advance(599999);
  const { permit } = parking.redeem(token, 'B 12');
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
  const { token } = first.issue();
  first.redeem(token, 'B 12');
  first.close();
  const second = openParking(file);
  assert.equal(second.list()[0].plate, 'B 12');
  assert.equal(second.status(token), 'used');
  second.close();
});
