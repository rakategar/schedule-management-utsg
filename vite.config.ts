import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Membuat /sw.js berisi daftar berkas awal build ini; versinya berubah setiap kali isi build berubah */
function serviceWorker(): Plugin {
  const PUBLIC = ['manifest.webmanifest', 'favicon.png', 'logo-usg.png', 'leadwithus.png', 'login-bg.webp', 'icons/icon-192.png', 'icons/badge-96.png'];
  return {
    name: 'service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const first = new Set<string>();
      const walk = (f: string) => {
        const c = bundle[f];
        if (!c || c.type !== 'chunk' || first.has(f)) return;
        first.add(f);
        c.imports.forEach(walk);
      };
      for (const c of Object.values(bundle)) {
        if (c.type === 'chunk' && c.isEntry) walk(c.fileName);
        if (c.type === 'asset' && c.fileName.endsWith('.css')) first.add(c.fileName);
      }
      const hash = createHash('sha256').update(Object.keys(bundle).sort().join('\n'));
      const html = bundle['index.html'];
      if (html?.type === 'asset') hash.update(html.source);
      for (const f of PUBLIC) hash.update(readFileSync(`public/${f}`));
      const tpl = readFileSync('sw/sw.js', 'utf8');
      hash.update(tpl);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: tpl.replace(/= 'reminder-utsg-__VERSION__'/, `= 'reminder-utsg-${hash.digest('hex').slice(0, 12)}'`)
          .replace('= __PRECACHE__', `= ${JSON.stringify(['/', ...[...first].map(f => `/${f}`), ...PUBLIC.map(f => `/${f}`)])}`),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  server: { port: 5173 },
});
