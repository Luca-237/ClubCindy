import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// En desarrollo, /api va al backend local (puerto 3015).
export default defineConfig({
  plugins: [react()],
  server: { port: 5195, strictPort: true, proxy: { '/api': 'http://localhost:3015' } }
});
