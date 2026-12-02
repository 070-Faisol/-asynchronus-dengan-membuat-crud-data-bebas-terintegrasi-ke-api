import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequestHandler } from './src/router.js';
import { RecordStorage } from './src/storage.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Creates an HTTP server configured with the record storage and static UI handler.
 * @param {{ dataFile?: string, publicDir?: string }} [options]
 * @returns {{ server: http.Server, storage: RecordStorage }}
 */
export function createAppServer(options = {}) {
  const dataFile = options.dataFile ?? path.join(__dirname, 'data', 'records.json');
  const publicDir = options.publicDir ?? path.join(__dirname, 'public');
  const storage = new RecordStorage(dataFile);
  const handler = createRequestHandler({ storage, publicDir });
  const server = http.createServer(handler);
  return { server, storage };
}

/**
 * Starts the HTTP server on the specified port and host.
 * @param {{ port?: number, host?: string, dataFile?: string, publicDir?: string }} [options]
 * @returns {Promise<{ server: http.Server, port: number, url: string, storage: RecordStorage }>}
 */
export async function startServer(options = {}) {
  const port = options.port ?? Number(process.env.PORT ?? 3000);
  const host = options.host ?? process.env.HOST ?? '127.0.0.1';
  const { server, storage } = createAppServer(options);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;
  const url = `http://${host}:${actualPort}`;
  return { server, port: actualPort, url, storage };
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  startServer()
    .then(({ url }) => {
      console.log(`Server CRUD Asynchronous aktif di ${url}`);
      console.log(`Endpoint REST API tersedia di ${url}/api/records`);
    })
    .catch((err) => {
      console.error('Gagal menjalankan server:', err);
      process.exitCode = 1;
    });
}
