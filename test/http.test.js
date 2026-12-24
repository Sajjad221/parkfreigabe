const assert = require('node:assert/strict');
const test = require('node:test');
const { once } = require('node:events');
const { openParking } = require('../parking');
const { createServer } = require('../server');

async function app(t) {
  const parking = openParking(':memory:');
  const server = createServer(parking);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); parking.close(); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const get = path => fetch(origin + path);
  const post = (path, plate, pin, from = origin) => fetch(origin + path, {
    method: 'POST', headers: { Origin: from, 'Content-Type': 'application/json' },
    body: JSON.stringify({ plate, pin })
  });
  return { origin, get, post, server };
}

test('HTTP: QR erzeugen, Formular aufrufen, Tippfehler korrigieren, Freigabe sehen', async t => {
  const { get, post } = await app(t);
  assert.match(await (await get('/')).text(), /PIN erstellen/);
  const { token, image, pin } = await (await post('/issue')).json();
  assert.match(image, /^data:image\/svg\+xml;base64,/);
  const path = '/p/' + token;
  assert.match(await (await get(path)).text(), /Kennzeichen/);
  assert.equal((await post(path, '??')).status, 422);
  assert.equal((await post(path, 'b-ab 123', pin)).status, 201);
  assert.equal((await post(path, 'B 2')).status, 410);
  assert.deepEqual(await (await get('/status/' + token)).json(), { status: 'used' });
  assert.equal((await (await get('/permits')).json()).permits[0].plate, 'B-AB 123');
});

test('HTTP: zwei zeitgleiche Bestätigungen ergeben genau eine Freigabe', async t => {
  const { get, post } = await app(t);
  const { token, pin } = await (await post('/issue')).json();
  const results = await Promise.all(['B 1', 'B 2'].map(plate => post('/p/' + token, plate, pin)));
  assert.deepEqual(results.map(r => r.status).sort(), [201, 410]);
  assert.equal((await (await get('/permits')).json()).permits.length, 1);
});

test('HTTP: fremde Herkunft, falsche Methode, erfundener Code und zu große Eingabe', async t => {
  const { get, post } = await app(t);
  assert.equal((await post('/issue', '', '', 'https://example.org')).status, 403);
  assert.equal((await get('/issue')).status, 404);
  assert.equal((await post('/p/' + 'a'.repeat(32), 'B 3')).status, 410);
  assert.equal((await post('/p/' + 'a'.repeat(32), 'a'.repeat(1100))).status, 413);
});

test('Simulierter Netzwerkzugriff erlaubt nur das Lieferantenformular', async t => {
  const { server } = await app(t);
  function outside(url, method = 'GET') {
    const host = '192.168.1.2:8080';
    const req = { socket: { remoteAddress: '192.168.1.3', localAddress: '192.168.1.2', localPort: 8080 },
      headers: { host, origin: 'http://' + host, 'content-type': 'application/json' }, method, url };
    return new Promise(resolve => server.emit('request', req, {
      setHeader() {}, writeHead(code) { resolve(code); }, end() {}
    }));
  }
  assert.equal(await outside('/p/' + 'a'.repeat(32)), 200);
  assert.equal(await outside('/'), 404);
  assert.equal(await outside('/permits'), 404);
  assert.equal(await outside('/issue', 'POST'), 404);
});

test('HTTP: Link allein reicht nicht und die PIN erscheint weder im Status noch in der Übersicht', async t => {
  const { post, get } = await app(t);
  const { token, pin } = await (await post('/issue')).json();
  const path = '/p/' + token;
  assert.deepEqual(await (await get('/status/' + token)).json(), { status: 'open' });
  assert.equal((await post(path, 'B 15')).status, 403);
  assert.equal((await post(path, 'B 15', Number(pin))).status, 403);
  assert.equal((await post(path, 'B 15', pin)).status, 201);
  const { permits } = await (await get('/permits')).json();
  assert.deepEqual(Object.keys(permits[0]).sort(), ['active', 'end', 'plate', 'start']);
});

test('HTTP: fünf parallele Fehlversuche sperren auch für die korrekte PIN', async t => {
  const { post, get } = await app(t);
  const { token, pin } = await (await post('/issue')).json();
  const wrong = pin === '000000' ? '000001' : '000000';
  const results = await Promise.all(Array.from({ length: 5 }, () => post('/p/' + token, 'B 13', wrong)));
  assert.deepEqual(results.map(r => r.status).sort(), [403, 403, 403, 403, 423]);
  assert.equal((await post('/p/' + token, 'B 13', pin)).status, 423);
  assert.deepEqual(await (await get('/status/' + token)).json(), { status: 'locked' });
  assert.deepEqual((await (await get('/permits')).json()).permits, []);
});
