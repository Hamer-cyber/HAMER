/*
 * Almacenamiento local (offline-first) sobre IndexedDB, en el almacenamiento interno de la app.
 * - store "kv": colecciones pequeñas (unidades, usuarios, turnos, rachas, config...)
 * - store "inspecciones": una fila por inspección (guardado incremental)
 * - store "blobs": fotos, firmas y PDF (data URL) con metadatos para retención
 */
(function () {
  'use strict';
  const NOMBRE = 'checkcarro', VERSION = 1;
  let db = null;
  const cacheInsp = new Map();
  const COLECCIONES = ['meta', 'config', 'unidades', 'usuarios', 'turnos', 'dias', 'fichas', 'tareas', 'rachas', 'insignias', 'alertas',
    'auditoria', 'pausas', 'salidas', 'fallasSorpresivas', 'fallasManual', 'notasCorreccion', 'colaSync', 'reemplazos', 'pautas', 'reportesGen'];

  function abrir() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(NOMBRE, VERSION);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
        if (!d.objectStoreNames.contains('inspecciones')) d.createObjectStore('inspecciones', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs', { keyPath: 'key' });
      };
      r.onsuccess = () => { db = r.result; res(db); };
      r.onerror = () => rej(r.error);
    });
  }
  function tx(stores, modo, fn) {
    return new Promise((res, rej) => {
      const t = db.transaction(stores, modo); let out;
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
      out = fn(t);
    });
  }
  function reqP(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

  async function cargar() {
    await abrir();
    const S = { inspecciones: [] }; let vacio = true;
    await tx(['kv', 'inspecciones'], 'readonly', (t) => {
      const kv = t.objectStore('kv');
      for (const c of COLECCIONES) reqP(kv.get(c)).then((v) => { if (v !== undefined) { S[c] = v; vacio = false; } });
      reqP(t.objectStore('inspecciones').getAll()).then((l) => { S.inspecciones = l; l.forEach((i) => cacheInsp.set(i.id, JSON.stringify(i))); });
    });
    return vacio ? null : S;
  }
  /** Guarda todo lo que cambió (colecciones completas + inspecciones modificadas). */
  async function guardar(S) {
    await tx(['kv', 'inspecciones'], 'readwrite', (t) => {
      const kv = t.objectStore('kv');
      for (const c of COLECCIONES) if (S[c] !== undefined) kv.put(S[c], c);
      const st = t.objectStore('inspecciones');
      for (const i of S.inspecciones) {
        const j = JSON.stringify(i);
        if (cacheInsp.get(i.id) !== j) { st.put(i); cacheInsp.set(i.id, j); }
      }
    });
  }
  async function guardarInspeccion(i) {
    const j = JSON.stringify(i);
    if (cacheInsp.get(i.id) === j) return;
    await tx(['inspecciones'], 'readwrite', (t) => t.objectStore('inspecciones').put(i));
    cacheInsp.set(i.id, j);
  }
  async function putBlob(key, data, meta) {
    await tx(['blobs'], 'readwrite', (t) => t.objectStore('blobs').put(Object.assign({ key, data, creado: Date.now() }, meta || {})));
    return key;
  }
  async function getBlob(key) {
    if (!key) return null;
    const r = await tx(['blobs'], 'readonly', (t) => reqP(t.objectStore('blobs').get(key)));
    return r || null;
  }
  async function getBlobData(key) { const b = await getBlob(key); return b ? b.data : null; }
  async function delBlob(key) { await tx(['blobs'], 'readwrite', (t) => t.objectStore('blobs').delete(key)); }
  async function allBlobs() { return tx(['blobs'], 'readonly', (t) => reqP(t.objectStore('blobs').getAll())); }
  async function marcarBlob(key, cambios) {
    const b = await getBlob(key); if (!b) return;
    Object.assign(b, cambios); await tx(['blobs'], 'readwrite', (t) => t.objectStore('blobs').put(b));
  }
  /** Limpieza: fotos sincronizadas > N días y PDF temporales > M días. Las no sincronizadas nunca se borran. */
  async function limpiar(now, diasFotos, diasPdf) {
    const todos = await allBlobs(); let n = 0;
    for (const b of todos) {
      const edad = (now - b.creado) / 86400000;
      if ((b.tipo === 'foto' && b.sincronizado && edad > diasFotos) || (b.tipo === 'pdf' && b.temporal && edad > diasPdf)) { await delBlob(b.key); n++; }
    }
    return n;
  }
  async function borrarTodo() {
    await tx(['kv', 'inspecciones', 'blobs'], 'readwrite', (t) => { t.objectStore('kv').clear(); t.objectStore('inspecciones').clear(); t.objectStore('blobs').clear(); });
    cacheInsp.clear();
  }
  window.DB = { cargar, guardar, guardarInspeccion, putBlob, getBlob, getBlobData, delBlob, allBlobs, marcarBlob, limpiar, borrarTodo, COLECCIONES };
})();
