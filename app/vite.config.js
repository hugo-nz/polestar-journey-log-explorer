import { defineConfig } from 'vite';
import process from 'node:process';
import react from '@vitejs/plugin-react';

// Vercel serves from the domain root; GitHub Pages serves under the repository name.
const base = process.env.BASE_PATH ?? (process.env.VERCEL ? '/' : '/polestar-journey-log-explorer/');

export default defineConfig({
    plugins: [react()],
    base,
    // CLOUDKIT_* so the CloudKit settings can be named without the VITE_ prefix (all are public).
    envPrefix: ['VITE_', 'CLOUDKIT_'],
    build: {
        outDir: 'dist',
        assetsDir: 'assets',
    },
});
