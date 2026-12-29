import { type ConfigEnv, mergeConfig } from 'vite';
import base from './vite.config.ts';

export default async (env: ConfigEnv) => mergeConfig(await base(env), {
  // The upstream test profile skips animated icons. Enable their normal worker for UI review.
  plugins: [{
    name: 'review-media-workers',
    enforce: 'pre',
    transform(source, id) {
      if (id.endsWith('/util/launchMediaWorkers.ts')) return source.replace('if (IS_TEST) return [];', '');
      return undefined;
    },
  }],
  build: {
    rolldownOptions: { input: 'demo.html' },
    outDir: process.env.FIXTURE_OUT,
    emptyOutDir: false,
    minify: false,
    sourcemap: false,
    reportCompressedSize: false,
  },
});
