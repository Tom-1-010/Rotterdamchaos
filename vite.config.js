import {defineConfig} from 'vite';
import rcPlugin from './scripts/vite-plugin-rc.mjs';
export default defineConfig({
  plugins:[rcPlugin()],
  build:{chunkSizeWarningLimit:900}
});
