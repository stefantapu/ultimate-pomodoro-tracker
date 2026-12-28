import {defineConfig} from 'vite';
import handler from '../api/pulse.js';


export default defineConfig({
  plugins:[{
    name:'local-pulse-api',
    configureServer(server){
      server.middlewares.use('/api/pulse',handler);
    },
    configurePreviewServer(server){
      server.middlewares.use('/api/pulse',handler);
    }
  }]
});
