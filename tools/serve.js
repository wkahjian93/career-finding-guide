/* Local test server: serves docs/ and runs the real server/Code.gs in memory (see gas.js).
   Nothing here is published. The codes are throwaway values for local testing only. */
const http = require('http'), fs = require('fs'), path = require('path');
const {load} = require('./gas');
const ROOT = path.join(__dirname, '..', 'docs');
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg'};
const {call, ctx} = load({TEAM_CODE: 'local-team', LEADER_CODE: 'local-leader-code'});
ctx.setup();

http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/api') {
    let body = '';
    req.on('data', d => body += d);
    req.on('end', () => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(call(JSON.parse(body)))); });
    return;
  }
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/config.js') { res.setHeader('Content-Type', 'text/javascript'); return res.end("window.CFG_CONFIG = {api: '/api'};"); }
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; return res.end('Not found'); }
  res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
}).listen(5190, () => console.log('http://localhost:5190'));
