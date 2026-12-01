# CheckCarro Bomberos (Capacitor · Android)

Inspección mecánica preoperacional estandarizada del material mayor — Cuerpo de Bomberos de Puente Alto.
Proyecto R1 "Detección temprana e inspecciones estandarizadas" · Grupo 2 · INACAP. Base técnica: NFPA 1910 (2024).

App web offline (HTML + JavaScript, sin empaquetador) envuelta con **Capacitor 7** para generar el APK de Android.

---

## 1. Generar el APK sin instalar nada (recomendado): GitHub Actions

1. Crea una cuenta en <https://github.com> (si no tienes) y un repositorio nuevo, por ejemplo `checkcarro-bomberos` (puede ser privado).
2. En el repositorio, toca **Add file → Upload files** y arrastra **todo el contenido** de esta carpeta (incluida la carpeta oculta `.github`).
   - Si tu explorador no muestra `.github`, crea el archivo a mano: **Add file → Create new file**, nombre `.github/workflows/apk.yml`, y pega el contenido de ese archivo.
3. Toca **Commit changes**. Se inicia sola la compilación (pestaña **Actions**, ≈ 5–8 min).
4. Al terminar en verde:
   - **Releases** (columna derecha del repositorio) → `CheckCarro-Bomberos.apk`. Ábrelo desde el teléfono y descárgalo directo.
   - O bien **Actions → la ejecución → Artifacts → CheckCarro-Bomberos-APK** (viene en .zip).
5. En el teléfono: abre el APK y permite **"Instalar apps de orígenes desconocidos"** cuando lo pida.

## 2. Generar el APK en tu computador

Requisitos: Node.js 20+ , JDK 21 y Android Studio (con el SDK de Android).

```bash
npm install
npm test                 # pruebas unitarias
npm run android:add      # crea la carpeta android/ (solo la primera vez)
npm run android:patch    # minSdk 26, permisos, nombre e íconos
npm run android:sync     # copia www/ al proyecto Android
cd android
./gradlew assembleDebug  # en Windows: gradlew.bat assembleDebug
```

APK: `android/app/build/outputs/apk/debug/app-debug.apk`.
También puedes abrir la carpeta `android/` en Android Studio y usar **Build → Build APK(s)**, o instalar directo con `npx cap run android`.

Probar en el navegador del PC (sin cámara nativa): `npx http-server www -p 8080` y abrir <http://localhost:8080>.

## 3. Usuarios de prueba (un usuario por rol)

| Nombre | Rol | PIN |
|---|---|---|
| Juan Pérez | Maquinista | 1111 |
| Pedro Soto | Cuartelero | 2222 |
| Ana Muñoz | Voluntario (rotación) | 6666 |
| Camila Díaz | Capitán | 3333 |
| Luis Fuentes | Comandancia | 4444 |
| Raúl Vera | Taller | 5555 |
| Administrador | Administrador | 0000 |

Carros de prueba: **B-4** (camión bomba, ABCD12), **Z-4** (camioneta, FGHJ34), **J-4** (camión aljibe, KLMN56).
Sus QR se imprimen desde **Más → Administración → QR y cartilla**.

Para la presentación: **Más → Administración → Umbrales y horarios → "Simular cambio de turno / día"** (solo en la versión de prueba; se desactiva poniendo `debug: false` en `www/js/build-config.js`).

## 4. Estructura

```
www/                      App (lo que va dentro del APK)
  index.html
  checklists.json         Pautas: 15 ítems de ronda por tipo + emergencia y post-emergencia (secciones 6 y 7)
  css/app.css             Estilo: semáforo, botones grandes (64/88/120 dp), modo oscuro
  js/logic.js             Lógica pura: semáforo, desacuerdo, reiteraciones, turnos y días en America/Santiago,
                          RolloverManager idempotente, rachas, bloqueos, indicadores
  js/db.js                Almacenamiento local (IndexedDB en el almacenamiento interno de la app)
  js/native.js            Puente con Android: escáner QR ML Kit, compartir, notificaciones, botón atrás
  js/pdf.js               PDF: ficha de taller, inspección, QR (7×7 cm), cartilla, reportes
  js/app.js, js/app2.js   Pantallas P1–P13
  img/ref/                Fotos de referencia "bien/mal" (placeholders reemplazables)
  vendor/                 pdf-lib, JSZip, generador QR (todo local, sin internet)
scripts/                  Generador de checklists.json, ajuste del proyecto Android
tests/logic.test.cjs      30 pruebas unitarias
.github/workflows/apk.yml Compilación automática del APK
```

## 5. Cómo se cumple el documento de requisitos

| Requisito | Implementación |
|---|---|
| 100 % sin internet | Todo (pautas, fotos, firmas, PDF, QR) se guarda y genera en el teléfono. |
| Ronda de 15 ítems por zonas, orden fijo | Asistente a pantalla completa, sin saltar ítems ni zonas; temporizador por zona que pasa a ámbar y nunca bloquea; diagrama del carro. |
| Doble verificación y regla de desacuerdo | "Resumen de zona": el verificador confirma o corrige; se guarda la más severa, se marca "desacuerdo" y el capitán lo resuelve. |
| Semáforo (sección 5) | `calcularSemaforo` en `logic.js`; reiteraciones, prioridad alta con 3 R en una zona. |
| Bloqueo NO APTO | Rojo o post-emergencia pendiente → NO APTO. Solo vuelve a APTO con ficha liberada + reinspección reforzada. Salida forzada con firma y motivo. |
| QR | JSON `{"v":1,"cia","unidad","patente","tipo"}`; ML Kit con linterna; "Carro no registrado" → lista o patente. |
| Fotos | Cámara del teléfono, JPEG ≤ 1280 px calidad 80, marca de agua y fecha en EXIF. |
| Ficha de taller | Automática en rojo, a pedido en amarillo, PDF para compartir (WhatsApp, correo, Bluetooth). |
| Turnos, días, semanas y meses | `rollover()` idempotente con puesta al día; días de 23/25 h por cambio de horario; protección contra cambio de hora. |
| Rachas e insignias | Compañía, carro "sin fallas sorpresivas" y personal privada; CUMPLE / NO CUMPLE / PAUSA, tolerancia, hitos 7/30/100/365. |
| Indicadores | Mes y carro, flecha vs. mes anterior, barras semanales, "sin línea base" hasta 4 semanas de piloto. |
| Inmutabilidad y auditoría | Inspección cerrada en solo lectura; "Nota de corrección" con PIN del capitán; registro de auditoría. |
| Respaldo | .zip (datos + fotos + firmas) con restauración; CSV y PDF. |
| Sincronización opcional | Firebase por REST (Storage → Firestore), solo agrega registros, reintentos con espera exponencial. |

## 6. Diferencias con el stack del documento (por usar Capacitor)

El documento pedía Kotlin + Compose. Al hacerlo con Capacitor, estas piezas cambian de forma, no de función:

- **Room + SQLCipher → IndexedDB** en el almacenamiento interno y privado de la app (no cifrado). PIN con PBKDF2 y sal.
- **WorkManager → el motor de turnos corre al abrir la app, al volver a ella y cada minuto mientras está abierta**, y la puesta al día procesa todo lo atrasado. Las notificaciones de cambio de turno quedan programadas en Android y llegan aunque la app esté cerrada.
- **CameraX → la cámara nativa del teléfono** (pantalla completa, con su propio flash).
- **Dictado por voz → el micrófono del teclado** (Gboard dicta sin conexión si el idioma está descargado). El WebView de Android no trae reconocimiento de voz.
- **Pendiente para una versión siguiente:** el QR opcional por cajonera (Z6).

## 7. Pruebas

```bash
npm test
```
Cubren: semáforo (verde, amarillo, rojo, prioridad alta), cierre con ítems sin calificar o sin firmas, desacuerdo, turnos Día/Noche, días de 23 y 25 h, cambio de turno, idempotencia, tolerancia de 30 min, puesta al día de 3 días, hora retrocedida, rachas (CUMPLE, NO CUMPLE, PAUSA, tolerancia, hito de 7 días, falla sorpresiva), bloqueo rojo hasta ficha liberada + reforzada, post-emergencia, días detenido, reiteraciones e indicadores.
