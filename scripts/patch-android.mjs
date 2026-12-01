// Ajusta el proyecto Android generado por "npx cap add android":
// minSdk 26, permisos del AndroidManifest, nombre e íconos de la app.
// Es idempotente: se puede ejecutar varias veces.
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const AND = 'android';
if (!existsSync(AND)) { console.error('Falta la carpeta android/. Ejecuta: npx cap add android'); process.exit(1); }

// 1) minSdk 26
const vars = join(AND, 'variables.gradle');
if (existsSync(vars)) {
  let v = readFileSync(vars, 'utf8');
  v = v.replace(/minSdkVersion\s*=\s*\d+/, 'minSdkVersion = 26');
  writeFileSync(vars, v);
  console.log('minSdkVersion = 26');
}

// 2) Permisos
const manPath = join(AND, 'app/src/main/AndroidManifest.xml');
let man = readFileSync(manPath, 'utf8');
const permisos = [
  '<uses-permission android:name="android.permission.INTERNET" />',
  '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
  '<uses-permission android:name="android.permission.CAMERA" />',
  '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
  '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
  '<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />',
  '<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />',
  '<uses-permission android:name="android.permission.WAKE_LOCK" />',
  '<uses-permission android:name="android.permission.VIBRATE" />',
  '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
  '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
  '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />',
  '<uses-feature android:name="android.hardware.camera" android:required="false" />',
  '<uses-feature android:name="android.hardware.camera.flash" android:required="false" />',
];
const faltan = permisos.filter((p) => !man.includes(p.match(/name="([^"]+)"/)[1] + '"'));
if (faltan.length) {
  man = man.replace(/<\/manifest>\s*$/, `    ${faltan.join('\n    ')}\n</manifest>\n`);
  console.log(`Permisos agregados: ${faltan.length}`);
}
writeFileSync(manPath, man);

// 3) Nombre visible
const strings = join(AND, 'app/src/main/res/values/strings.xml');
if (existsSync(strings)) {
  let s = readFileSync(strings, 'utf8');
  s = s.replace(/<string name="app_name">[^<]*<\/string>/, '<string name="app_name">CheckCarro Bomberos</string>')
    .replace(/<string name="title_activity_main">[^<]*<\/string>/, '<string name="title_activity_main">CheckCarro Bomberos</string>');
  writeFileSync(strings, s);
}

// 4) Íconos
const res = join(AND, 'app/src/main/res');
for (const dir of readdirSync('resources/android-res')) {
  const dest = join(res, dir); mkdirSync(dest, { recursive: true });
  for (const f of readdirSync(join('resources/android-res', dir))) copyFileSync(join('resources/android-res', dir, f), join(dest, f));
}
const bg = join(res, 'values/ic_launcher_background.xml');
writeFileSync(bg, '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#B71C1C</color>\n</resources>\n');
console.log('Íconos y nombre listos. Proyecto Android ajustado.');
