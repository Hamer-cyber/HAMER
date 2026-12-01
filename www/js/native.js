/*
 * Puente con Android vía plugins de Capacitor, con alternativas web
 * para que la misma app funcione también en un navegador (pruebas).
 */
(function () {
  'use strict';
  // Sin empaquetador: vendor/capacitor.js (copiado desde @capacitor/core al compilar) expone
  // Capacitor.registerPlugin, que crea el puente hacia cada plugin nativo por su nombre.
  const C = () => window.Capacitor;
  const isNative = () => !!(C() && C().isNativePlatform && C().isNativePlatform());
  const NOMBRES = ['BarcodeScanner', 'Filesystem', 'Share', 'LocalNotifications', 'Haptics', 'Network', 'App'];
  let cache = null;
  const P = () => {
    if (!isNative()) return {};
    if (cache) return cache;
    cache = {};
    for (const n of NOMBRES) {
      try { cache[n] = C().registerPlugin ? C().registerPlugin(n) : (C().Plugins || {})[n]; } catch (e) { cache[n] = (C().Plugins || {})[n]; }
    }
    return cache;
  };

  function haptic() {
    try { if (P().Haptics) P().Haptics.impact({ style: 'LIGHT' }).catch(() => {}); else if (navigator.vibrate) navigator.vibrate(25); } catch (e) { /* sin vibración */ }
  }

  // ------------------------------------------------------------- escáner QR
  // Nativo: ML Kit (modelo incluido en la APK) con vista de cámara detrás del WebView.
  // Web: BarcodeDetector + getUserMedia. Si nada existe, devuelve null y la app ofrece la lista.
  function overlay(onTorch, onCancel, video) {
    const d = document.createElement('div'); d.className = 'scanner barcode-scanner-modal';
    d.innerHTML = `<div class="grow" style="position:relative;flex:1">${video ? '' : ''}<div class="marco"></div>
      <p style="position:absolute;bottom:8px;width:100%;text-align:center;color:#fff;font-size:20px;font-weight:700">Apunta al código QR del carro</p></div>
      <div class="acciones"><button class="btn block warn" id="scTorch" aria-label="Encender o apagar linterna">🔦 Linterna</button>
      <button class="btn block gris" id="scCancel" aria-label="Cancelar escaneo">Cancelar</button></div>`;
    if (video) { d.style.background = '#000'; d.firstElementChild.prepend(video); video.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover'; }
    else d.style.background = 'transparent';
    document.body.appendChild(d);
    d.querySelector('#scTorch').onclick = onTorch; d.querySelector('#scCancel').onclick = onCancel;
    return d;
  }

  async function scanQR() {
    const BS = P().BarcodeScanner;
    if (isNative() && BS) {
      try {
        const perm = await BS.requestPermissions();
        if (perm.camera !== 'granted' && perm.camera !== 'limited') return { error: 'Sin permiso de cámara' };
        return await new Promise(async (resolve) => {
          let done = false; const handles = [];
          const fin = async (val) => {
            if (done) return; done = true;
            try { await BS.stopScan(); } catch (e) { /* ignore */ }
            for (const h of handles) try { (await h).remove(); } catch (e) { /* ignore */ }
            document.documentElement.classList.remove('escaneando'); ov.remove(); resolve(val);
          };
          const onScan = (ev) => { const b = (ev.barcodes || (ev.barcode ? [ev.barcode] : []))[0]; if (b && b.rawValue) fin({ texto: b.rawValue }); };
          handles.push(BS.addListener('barcodesScanned', onScan)); handles.push(BS.addListener('barcodeScanned', onScan));
          document.documentElement.classList.add('escaneando');
          const ov = overlay(() => BS.toggleTorch().catch(() => {}), () => fin(null), null);
          try { await BS.startScan({ formats: ['QR_CODE'] }); } catch (e) { fin({ error: String(e.message || e) }); }
        });
      } catch (e) { return { error: String(e.message || e) }; }
    }
    if ('BarcodeDetector' in window && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); } catch (e) { return { error: 'No se pudo abrir la cámara' }; }
      const video = document.createElement('video'); video.setAttribute('playsinline', ''); video.muted = true; video.srcObject = stream; await video.play();
      const det = new window.BarcodeDetector({ formats: ['qr_code'] });
      return new Promise((resolve) => {
        let done = false, torch = false;
        const track = stream.getVideoTracks()[0];
        const fin = (v) => { if (done) return; done = true; stream.getTracks().forEach((t) => t.stop()); ov.remove(); resolve(v); };
        const ov = overlay(() => { torch = !torch; track.applyConstraints({ advanced: [{ torch }] }).catch(() => {}); }, () => fin(null), video);
        const loop = async () => {
          if (done) return;
          try { const r = await det.detect(video); if (r[0]) return fin({ texto: r[0].rawValue }); } catch (e) { /* frame no listo */ }
          setTimeout(loop, 150);
        };
        loop();
      });
    }
    return { error: 'sin-escaner' };
  }

  // ------------------------------------------------------------ compartir
  function dataUrlToBase64(d) { return d.slice(d.indexOf(',') + 1); }
  async function compartirArchivo(nombre, dataUrl, titulo, texto) {
    const { Filesystem, Share } = P();
    if (isNative() && Filesystem && Share) {
      const w = await Filesystem.writeFile({ path: nombre, data: dataUrlToBase64(dataUrl), directory: 'CACHE' });
      await Share.share({ title: titulo || nombre, text: texto || '', files: [w.uri], dialogTitle: 'Compartir' });
      return true;
    }
    const a = document.createElement('a'); a.href = dataUrl; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    return true;
  }
  async function compartirTexto(texto, titulo) {
    const { Share } = P();
    try {
      if (isNative() && Share) { await Share.share({ title: titulo || 'CheckCarro', text: texto, dialogTitle: 'Avisar' }); return true; }
      if (navigator.share) { await navigator.share({ title: titulo, text: texto }); return true; }
    } catch (e) { return false; }
    window.open('https://wa.me/?text=' + encodeURIComponent(texto), '_blank');
    return true;
  }

  // -------------------------------------------------------- notificaciones
  let notifId = 1;
  async function permisosNotif() {
    const LN = P().LocalNotifications;
    try { if (isNative() && LN) await LN.requestPermissions(); else if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission(); } catch (e) { /* ignore */ }
  }
  async function notificar(titulo, cuerpo, enMs) {
    const LN = P().LocalNotifications;
    try {
      if (isNative() && LN) {
        await LN.schedule({ notifications: [{ id: (notifId++ % 100000) + 1000, title: titulo, body: cuerpo, schedule: enMs ? { at: new Date(enMs), allowWhileIdle: true } : undefined }] });
        return;
      }
      if (!enMs && 'Notification' in window && Notification.permission === 'granted') new Notification(titulo, { body: cuerpo });
    } catch (e) { /* ignore */ }
  }
  /** Programa avisos de cambio de turno (funcionan aunque la app esté cerrada). */
  async function programarCambios(horas) {
    const LN = P().LocalNotifications; if (!(isNative() && LN)) return;
    try {
      const ids = [1, 2, 3, 4, 5, 6].map((i) => ({ id: i }));
      await LN.cancel({ notifications: ids }).catch(() => {});
      await LN.schedule({ notifications: horas.slice(0, 6).map((t, i) => ({ id: i + 1, title: 'Cambio de turno', body: 'Nueva ronda pendiente para cada carro. Revisa la tarjeta "Inspector del día".', schedule: { at: new Date(t), allowWhileIdle: true } })) });
    } catch (e) { /* ignore */ }
  }

  function onBack(fn) { const A = P().App; if (A) A.addListener('backButton', fn); }
  function onResume(fn) { const A = P().App; if (A) A.addListener('resume', fn); document.addEventListener('visibilitychange', () => { if (!document.hidden) fn(); }); }
  function salirApp() { const A = P().App; if (A) A.exitApp(); }
  async function online() {
    const N = P().Network;
    try { if (N) return (await N.getStatus()).connected; } catch (e) { /* ignore */ }
    return navigator.onLine;
  }
  function onRed(fn) { const N = P().Network; if (N) N.addListener('networkStatusChange', fn); window.addEventListener('online', fn); window.addEventListener('offline', fn); }

  window.Native = { isNative, haptic, scanQR, compartirArchivo, compartirTexto, permisosNotif, notificar, programarCambios, onBack, onResume, salirApp, online, onRed };
})();
