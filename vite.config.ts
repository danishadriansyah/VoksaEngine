import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { voksaOfflineThreePlugin } from './vite-offline-three-plugin.mjs';

export default defineConfig({
  plugins: [react(), tailwindcss(), voksaOfflineThreePlugin()],
  server: {
    port: 5174,
  },
});
