import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';

export default defineConfig({
    build: {
        outDir: 'lib',
        lib: {
            entry: resolve(import.meta.dirname, 'src/index.ts'),
            formats: ['es', 'cjs'],
            fileName: (format) => `index.${format === 'es' ? 'js' : 'cjs'}`,
        },
        rollupOptions: {
            external: ['react', 'axios', '@tanstack/react-query'],
        },
        sourcemap: true,
    },
    plugins: [
        dts({
            include: ['src'],
            outDir: 'lib',
            rollupTypes: true,
        }),
    ],
});
