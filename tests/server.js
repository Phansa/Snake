// Tiny static file server for the integration tests (no dependencies).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.gif': 'image/gif',
	'.svg': 'image/svg+xml',
	'.ico': 'image/x-icon'
};

function start() {
	const server = http.createServer((req, res) => {
		let rel = decodeURIComponent(req.url.split('?')[0]);
		if (rel.endsWith('/')) rel += 'index.html';
		const file = path.join(ROOT, rel);
		if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
		fs.readFile(file, (err, data) => {
			if (err) { res.writeHead(404); res.end('Not found'); return; }
			res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
			res.end(data);
		});
	});
	return new Promise((resolve) => {
		server.listen(0, '127.0.0.1', () => {
			resolve({ url: 'http://127.0.0.1:' + server.address().port + '/', close: () => new Promise((r) => server.close(r)) });
		});
	});
}

module.exports = { start };
