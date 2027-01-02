import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  define: {
    __RACER_PROFILE__: JSON.stringify(command === 'serve'),
    __ANALYTICS_DEV__: JSON.stringify(command === 'serve'),
  },
  plugins: [{
    name: 'local-performance-samples',
    apply: 'serve',
    configureServer(server) {
      const samples: unknown[] = [];
      server.middlewares.use('/__racer_performance', (req, res) => {
        const request = req as unknown as {
          method?: string;
          socket: { remoteAddress?: string };
          on(event: string, listener: (chunk?: unknown) => void): void;
          destroy(): void;
        };
        const address = request.socket.remoteAddress;
        if (address !== '127.0.0.1' && address !== '::1' && address !== '::ffff:127.0.0.1') {
          res.statusCode = 403;
          res.end();
          return;
        }
        res.setHeader('Cache-Control', 'no-store');
        if (request.method === 'GET') {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(samples));
          return;
        }
        if (request.method !== 'POST') { res.statusCode = 405; res.end(); return; }
        let body = '';
        request.on('data', chunk => {
          body += String(chunk);
          if (body.length > 8192) request.destroy();
        });
        request.on('end', () => {
          try {
            samples.push({ receivedAt: Date.now(), sample: JSON.parse(body) });
            if (samples.length > 40) samples.shift();
            res.statusCode = 204;
          } catch { res.statusCode = 400; }
          res.end();
        });
      });
    },
  }],
  // Relative asset paths make the build work both at a custom domain
  // and at https://username.github.io/repository-name/.
  base: './',
  server: {
    host: true,
  },
}));
