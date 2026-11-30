'use strict';
// Test-Ersatz für tor.exe: liest SocksPort aus der torrc, meldet „Bootstrapped …“ und
// betreibt einen kleinen SOCKS5-Proxy. Alle *.example-Namen zeigen auf 127.0.0.1.
const fs = require('fs');
const net = require('net');
const rc = fs.readFileSync(process.argv[process.argv.indexOf('-f') + 1], 'utf8');
const port = Number(/SocksPort 127\.0\.0\.1:(\d+)/.exec(rc)[1]);
const log = process.env.FAKE_TOR_LOG;
const note = (s) => { if (log) fs.appendFileSync(log, s + '\n'); };
note('START ' + (/ExitNodes \{(\w+)\}/.exec(rc) || [, 'auto'])[1]);
net.createServer((c) => {
  c.once('data', () => {
    c.write(Buffer.from([5, 0]));
    c.once('data', (req) => {
      let host, i;
      if (req[3] === 3) { const n = req[4]; host = req.slice(5, 5 + n).toString(); i = 5 + n; }
      else if (req[3] === 1) { host = Array.from(req.slice(4, 8)).join('.'); i = 8; }
      else { c.end(); return; }
      const p = req.readUInt16BE(i);
      note('CONNECT ' + host + ':' + p);
      const target = host.endsWith('.example') ? '127.0.0.1' : host;
      const up = net.connect(p, target, () => {
        c.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0]));
        c.pipe(up); up.pipe(c);
      });
      up.on('error', () => { try { c.end(Buffer.from([5, 4, 0, 1, 0, 0, 0, 0, 0, 0])); } catch {} });
      c.on('error', () => up.destroy());
    });
  });
}).listen(port, '127.0.0.1', () => {
  console.log('[notice] Bootstrapped 10% (conn_done): Connected to a relay');
  setTimeout(() => console.log('[notice] Bootstrapped 55% (loading_descriptors)'), 300);
  setTimeout(() => console.log('[notice] Bootstrapped 100% (done): Done'), 700);
});
