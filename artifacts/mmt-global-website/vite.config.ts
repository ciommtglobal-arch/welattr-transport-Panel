import path from 'path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

import runtimeErrorOverlay from '@replit/vite-plugin-runtime-error-modal';

// Vite does not need a port while creating static assets. Replit supplies
// PORT/BASE_PATH for the running preview, but local and publish builds may
// evaluate this config without those service variables.
const rawPort = process.env.PORT ?? '25030';

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const basePath = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base: basePath,
  plugins: [
    {
      name: 'private-preview-no-analytics',
      apply: 'serve',
      // The development founder panel may show personal mailbox metadata.
      transformIndexHtml(html) {
        return html.replace(/<script\b[^>]*>(?:(?!<\/script>)[\s\S])*?posthog\.init\((?:(?!<\/script>)[\s\S])*?<\/script>/gi, '');
      },
    },
    react(),
    tailwindcss({ optimize: false }),
    runtimeErrorOverlay({
      // Mobile browsers can emit resource errors without an Error object.
      // Do not interrupt the form with an unhelpful "(unknown runtime error)"
      // overlay; real runtime errors still pass through to the overlay.
      filter: (error) => error.message !== "(unknown runtime error)",
    }),
    ...(process.env.NODE_ENV !== 'production' &&
    process.env.REPL_ID !== undefined
      ? [
          await import('@replit/vite-plugin-cartographer').then((m) =>
            m.cartographer({
              root: path.resolve(import.meta.dirname, '..'),
            }),
          ),
          await import('@replit/vite-plugin-dev-banner').then((m) =>
            m.devBanner(),
          ),
        ]
      : []),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      '@assets': path.resolve(
        import.meta.dirname,
        '..',
        '..',
        'attached_assets',
      ),
    },
    dedupe: ['react', 'react-dom'],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, 'dist/public'),
    emptyOutDir: true,
  },
  server: {
    port,
    strictPort: true,
    host: '0.0.0.0',
    allowedHosts: true,
    // The proxied preview can crash when Vite invalidates the virtual React
    // refresh module. Keep the preview stable; reload after source edits.
    hmr: false,
    ws: false,
    fs: {
      strict: true,
      // Preserve Vite defaults; this document belongs behind the founder API.
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/TASK_BOARD.md'],
    },
  },
  preview: {
    port,
    host: '0.0.0.0',
    allowedHosts: true,
  },
});
