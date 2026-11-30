import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Produces one self-contained dist-single/index.html (open by double-click, or upload anywhere).
export default defineConfig({ plugins: [react(), viteSingleFile()], build: { outDir: 'dist-single' } });
