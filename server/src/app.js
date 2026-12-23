import { createServer } from 'node:http';

export function createAppServer() {
  return createServer((request, response) => {
    const path = request.url.split('?')[0];
    const healthy = request.method === 'GET' && path === '/api/health';
    response.writeHead(healthy ? 200 : 404, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store'
    });
    response.end(JSON.stringify(healthy ? { status: 'ok' } : { error: { code: 'NOT_FOUND' } }));
  });
}
