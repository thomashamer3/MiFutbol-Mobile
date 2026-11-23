import { copyFileSync, existsSync, mkdirSync } from 'node:fs';

const origen = 'node_modules/sql.js/dist/sql-wasm.wasm';
const destino = 'src/assets/sql-wasm.wasm';

if (existsSync(origen)) {
  mkdirSync('src/assets', { recursive: true });
  copyFileSync(origen, destino);
}
