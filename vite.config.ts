import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks: (id) => {
            if (id.includes('node_modules')) {
              if (id.includes('react-dom') || id.includes('react-router-dom') || /node_modules[\\/]react[\\/]/.test(id)) {
                return 'react-vendor';
              }
              if (id.includes('motion')) return 'motion-vendor';
              if (id.includes('recharts') || id.includes('d3-')) return 'charts-vendor';
              if (id.includes('lucide-react')) return 'icons-vendor';
              if (id.includes('zod')) return 'zod-vendor';
            }
          },
        },
      },
    },
    server: {
      host: '0.0.0.0',
      port: parseInt(process.env.CLIENT_PORT || '3000', 10),
      allowedHosts: true as const,
      proxy: {
        '/api': {
          target: process.env.VITE_API_TARGET || 'http://127.0.0.1:5000',
          changeOrigin: true,
          secure: false,
        },
      },
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true; ignore generated logs & runtime data to prevent reload loops.
      watch:
        process.env.DISABLE_HMR === 'true'
          ? null
          : {
              ignored: ['**/logs/**', '**/server/data/**', '**/dist/**'],
            },
    },
  };
});
