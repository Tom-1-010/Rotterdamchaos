import {defineConfig} from 'vite';
import rcPlugin from './scripts/vite-plugin-rc.mjs';
export default defineConfig({
  plugins:[rcPlugin()],
  server:{watch:{ignored:['**/config/worlds/**','**/public/assets/**','**/data/geo/**']}},   // rc.world.save schrijft hier; geen volledige herlaadbeurt tijdens het spel
  build:{chunkSizeWarningLimit:900}
});
