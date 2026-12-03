// @ts-check
import { defineConfig } from 'astro/config';

// OffsetCalc: static Astro build on Cloudflare Pages, served at offsetcalc.sujikumar.com.
export default defineConfig({
  site: 'https://offsetcalc.sujikumar.com',
  output: 'static',
  outDir: './dist',
  build: { format: 'directory', inlineStylesheets: 'auto' },
  trailingSlash: 'ignore',
});
