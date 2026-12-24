const http = require('node:http');
const { readFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { networkInterfaces } = require('node:os');
const { openParking } = require('./parking');
const { qrImage } = require('./qr');

const LOCAL = '127.0.0.1';

function createServer(parking, lanIP = null) {
  return http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    function send(code, body, type = 'application/json') {
      res.writeHead(code, { 'Content-Type': type + '; charset=utf-8' });
      res.end(type === 'application/json' ? JSON.stringify(body) : body);
    }
    function file(name, type) {
      send(200, readFileSync(join(__dirname, 'public', name)), type);
    }

    try {
      const { remoteAddress, localAddress, localPort } = req.socket;
      const admin = remoteAddress === LOCAL && localAddress === LOCAL;
      const host = localAddress + ':' + localPort;
      if (req.headers.host !== host && !(admin && req.headers.host === 'localhost:' + localPort)) {
        return send(403, { error: 'host' });
      }
      const path = req.url;
      const pass = /^\/p\/([a-zA-Z0-9_-]{32})$/.exec(path);
      if (req.method === 'GET') {
        if (path === '/style.css') return file('style.css', 'text/css');
        if (path === '/driver.js') return file('driver.js', 'text/javascript');
        if (path === '/van.svg') return file('van.svg', 'image/svg+xml');
        if (pass) return file('driver.html', 'text/html');
        const status = /^\/status\/([a-zA-Z0-9_-]{32})$/.exec(path);
        if (status) return send(200, { status: parking.status(status[1]) });
        if (admin) {
          if (path === '/') return file('index.html', 'text/html');
          if (path === '/desk.js') return file('desk.js', 'text/javascript');
          if (path === '/permits') return send(200, { permits: parking.list(), lan: !!lanIP });
        }
      }
      if (req.method === 'POST') {
        if (req.headers.origin !== 'http://' + req.headers.host ||
            req.headers['content-type'] !== 'application/json') {
          return send(403, { error: 'origin' });
        }
        if (admin && path === '/issue') {
          const { token, pin, deadline } = parking.issue();
          const url = `http://${lanIP || LOCAL}:${localPort}/p/${token}`;
          return send(201, { token, pin, deadline, image: qrImage(url) });
        }
        if (pass) {
          let body = '';
          req.setEncoding('utf8');
          for await (const chunk of req) {
            body += chunk;
            if (body.length > 1024) return send(413, { error: 'plate' });
          }
          let input;
          try { input = JSON.parse(body); }
          catch { return send(400, { error: 'plate' }); }
          const result = parking.redeem(pass[1], input?.plate, input?.pin);
          if (result.permit) return send(201, result);
          if (result.error === 'pin') return send(403, result);
          if (result.error === 'locked') return send(423, result);
          return send(result.error === 'plate' ? 422 : 410, result);
        }
      }
      return send(404, { error: 'not_found' });
    } catch {
      console.error('Die Anfrage konnte nicht verarbeitet werden.');
      if (!res.headersSent) send(500, { error: 'server' });
      else res.end();
    }
  });
}

if (require.main === module) {
  const ip = process.argv[2];
  let interfaces = {};
  try { interfaces = networkInterfaces(); }
  catch { console.warn('Netzwerkadressen nicht verfügbar. Lokaler Modus.'); }
  const addresses = Object.values(interfaces).flat()
    .filter(n => n.family === 'IPv4' && !n.internal).map(n => n.address);
  if (ip && !addresses.includes(ip)) {
    console.error('Für den Handytest eine eigene IPv4-Adresse angeben:', addresses.join(', '));
    process.exit(1);
  }
  mkdirSync(join(__dirname, 'data'), { recursive: true, mode: 0o700 });
  const parking = openParking(join(__dirname, 'data', 'parking.sqlite'));
  const port = 8080;
  function listen(address) {
    const server = createServer(parking, ip);
    server.on('error', err => {
      console.error('Start auf ' + address + ':' + port + ' fehlgeschlagen:', err.message);
      process.exit(1);
    });
    server.listen(port, address);
  }
  listen(LOCAL);
  if (ip) listen(ip);
  console.log('Empfang im Browser öffnen: http://127.0.0.1:8080');
  if (ip) console.log('Handytest im eigenen Netzwerk über', ip, 'aktiv.');
  else for (const address of addresses) console.log('Optionaler Neustart für Handytest: node server.js', address);
}

module.exports = { createServer };
