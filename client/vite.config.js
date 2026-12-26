import {execFileSync} from 'node:child_process';
import {defineConfig} from 'vite';
import tailwindcss from '@tailwindcss/vite';
if(!process.env.VITE_BUILD_SHA){
  try {process.env.VITE_BUILD_SHA=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()}
  catch {process.env.VITE_BUILD_SHA='unknown'}
}
export default defineConfig({plugins:[tailwindcss()]});
