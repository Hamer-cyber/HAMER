// Copia el runtime de Capacitor (sin empaquetador) a www/vendor/capacitor.js
// para que la app pueda usar Capacitor.registerPlugin('Nombre').
import { copyFileSync, existsSync } from 'node:fs';

const candidatos = [
  'node_modules/@capacitor/core/dist/capacitor.js',
  'node_modules/@capacitor/core/dist/index.cjs.js',
];
const origen = candidatos.find((p) => existsSync(p));
if (!origen) {
  console.error('No se encontró @capacitor/core. Ejecuta primero: npm install');
  process.exit(1);
}
if (!origen.endsWith('capacitor.js')) {
  console.warn('Aviso: no está dist/capacitor.js; la app usará Capacitor.Plugins como respaldo.');
  process.exit(0);
}
copyFileSync(origen, 'www/vendor/capacitor.js');
console.log('OK: www/vendor/capacitor.js copiado desde', origen);
