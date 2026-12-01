/*
 * CheckCarro Bomberos — interfaz (parte 1): núcleo, ingreso, inicio, flota,
 * escaneo QR e inspección (P1–P10).
 */
(function () {
  'use strict';
  const L = window.Logic;
  const A = window.A = {
    S: null, CH: null, user: null, ruta: 'inicio', p: {}, offset: 0, ultimaAct: Date.now(),
    insp: null, items: [], idx: 0, vista: null, timers: [], online: true,
  };
  const BUILD = window.BUILD || { debug: true };
  const now = A.now = () => Date.now() + A.offset;
  const $ = (s) => document.querySelector(s);
  const esc = A.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ROLES = A.ROLES = { MAQUINISTA: 'Maquinista', CUARTELERO: 'Cuartelero', VOLUNTARIO: 'Voluntario', CAPITAN: 'Capitán', COMANDANCIA: 'Comandancia', TALLER: 'Taller', ADMIN: 'Administrador' };
  const TIPO_IC = A.TIPO_IC = { CAMIONETA: '🛻', CAMION_BOMBA: '🚒', CAMION_ALJIBE: '🚛' };
  const MOMENTO_TXT = A.MOMENTO_TXT = { RONDA: 'Ronda de inicio de turno', REFORZADA: 'Reinspección reforzada', EMERGENCIA: 'Checklist de emergencia', POST: 'Post-emergencia (reposición)' };
  const ACT = A.ACT = {};

  // ------------------------------------------------------------ utilidades
  A.toast = function (msg, ms) {
    const t = $('#toast'); t.textContent = msg; t.style.display = 'block';
    clearTimeout(A._tt); A._tt = setTimeout(() => (t.style.display = 'none'), ms || 3200);
  };
  A.unidad = (id) => A.S.unidades.find((u) => u.id === id);
  A.usuario = (id) => A.S.usuarios.find((u) => u.id === id);
  A.nombre = (id) => { const u = A.usuario(id); return u ? u.nombre : '—'; };
  A.pauta = (tipo, momento) => {
    const m = momento === 'REFORZADA' ? 'RONDA' : momento;
    return (A.S.pautas || A.CH.items).filter((i) => i.tipoCarro === tipo && i.momento === m).sort((a, b) => a.orden - b.orden);
  };
  A.semChip = (color, extra) => { const t = L.SEMAFORO_TXT[color] || L.SEMAFORO_TXT.GRIS; return `<span class="chip sem-${color || 'GRIS'}">${t.simbolo} ${t.titulo}${extra ? ' · ' + esc(extra) : ''}</span>`; };
  A.audit = (accion, entidad, entidadId, antes, despues) => {
    A.S.auditoria.push({ id: L.uuid(), usuarioId: A.user ? A.user.id : null, accion, entidad, entidadId: entidadId || null, antes: antes == null ? null : antes, despues: despues == null ? null : despues, timestamp: now(), deviceId: A.S.meta.deviceId });
    if (A.S.auditoria.length > 5000) A.S.auditoria.splice(0, A.S.auditoria.length - 5000);
  };
  A.guardar = async () => { try { await DB.guardar(A.S); } catch (e) { console.error(e); A.toast('No se pudo guardar. Revisa el espacio libre.'); } };
  A.guardarInsp = async () => { if (A.insp) { A.insp.ultimaActividad = now(); try { await DB.guardarInspeccion(A.insp); } catch (e) { console.error(e); } } };
  A.encolarSync = (entidad, entidadId) => { A.S.colaSync.push({ id: L.uuid(), entidad, entidadId, operacion: 'AGREGAR', intentos: 0, ultimoError: null, creado: now(), proximo: 0 }); };
  A.go = (ruta, p) => { A.ruta = ruta; A.p = p || {}; window.scrollTo(0, 0); render(); };
  function setTimer(fn, ms) { const id = setInterval(fn, ms); A.timers.push(id); return id; }
  function limpiarTimers() { A.timers.forEach(clearInterval); A.timers = []; }
  A.modal = (html) => { const m = $('#modal'); m.innerHTML = `<div class="hoja">${html}</div>`; m.classList.remove('hidden'); };
  A.cerrarModal = () => { const m = $('#modal'); m.classList.add('hidden'); m.innerHTML = ''; };
  ACT.cerrarModal = () => A.cerrarModal();
  A.confirmar = (texto, si, no) => new Promise((res) => {
    A.modal(`<h2>${esc(texto)}</h2><div class="grid2"><button class="btn block sec" id="cfNo">${esc(no || 'No')}</button><button class="btn block" id="cfSi">${esc(si || 'Sí')}</button></div>`);
    $('#cfNo').onclick = () => { A.cerrarModal(); res(false); }; $('#cfSi').onclick = () => { A.cerrarModal(); res(true); };
  });

  // PIN con PBKDF2 + sal (WebCrypto). Nunca en texto plano.
  function hex(buf) { return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join(''); }
  A.hashPin = async (pin, salHex) => {
    const sal = salHex || hex(crypto.getRandomValues(new Uint8Array(16)));
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(sal), iterations: 60000, hash: 'SHA-256' }, key, 256);
    return { pinHash: hex(bits), sal };
  };
  A.verificarPin = async (u, pin) => (await A.hashPin(pin, u.sal)).pinHash === u.pinHash;

  // ------------------------------------------------------- datos de prueba
  async function semilla() {
    const S = L.emptyState();
    const mk = (numero, patente, tipo) => ({ id: L.uuid(), compania: '4', numero, patente, tipo, codigoQR: JSON.stringify({ v: 1, cia: '4', unidad: numero, patente, tipo }), estadoActual: null, activo: true, ultimaInspeccion: null, diasDetenido: 0, ultimoKm: 0 });
    S.unidades.push(mk('B-4', 'ABCD12', 'CAMION_BOMBA'), mk('Z-4', 'FGHJ34', 'CAMIONETA'), mk('J-4', 'KLMN56', 'CAMION_ALJIBE'));
    const us = [['Juan Pérez', 'MAQUINISTA', '1111'], ['Pedro Soto', 'CUARTELERO', '2222'], ['Ana Muñoz', 'VOLUNTARIO', '6666'],
      ['Camila Díaz', 'CAPITAN', '3333'], ['Luis Fuentes', 'COMANDANCIA', '4444'], ['Raúl Vera', 'TALLER', '5555'], ['Administrador', 'ADMIN', '0000']];
    let o = 0;
    for (const [nombre, rol, pin] of us) S.usuarios.push(Object.assign({ id: L.uuid(), nombre, rol, activo: true, ordenRotacion: o++ }, await A.hashPin(pin)));
    S.config.pilotoInicio = L.diaOperativoId(now(), S.config);
    return S;
  }

  // ------------------------------------------------------------- rollover
  A.tick = async function (forzarRender) {
    if (!A.S) return;
    const ev = L.rollover(A.S, now());
    for (const e of ev) {
      if (e.tipo === 'TURNO_ABIERTO' && e.inspectorId && ev.filter((x) => x.tipo === 'TURNO_ABIERTO').pop() === e) {
        Native.notificar('Cambio de turno', `Inspector del día: ${A.nombre(e.inspectorId)} · Verificador: ${A.nombre(e.verificadorId)}`);
      }
      if (e.tipo === 'HORA_INCONSISTENTE') A.toast('La hora del teléfono cambió de forma extraña. Los registros quedan marcados "hora inconsistente".', 6000);
      if (e.tipo === 'LIMPIEZA') DB.limpiar(now(), A.S.config.retencionFotosDias, A.S.config.retencionPdfDias).catch(() => {});
      if (e.tipo === 'REPORTE_SEMANAL' && A.reporteAuto) A.reporteAuto('SEMANAL', e);
      if (e.tipo === 'REPORTE_MENSUAL' && A.reporteAuto) A.reporteAuto('MENSUAL', e);
      if (e.tipo === 'SYNC' && A.sync) A.sync();
    }
    const nuevas = A.S.alertas.filter((a) => !a.notificada);
    for (const a of nuevas) { a.notificada = true; Native.notificar(a.tipo === 'ROJA' ? 'ALERTA ROJA' : 'CheckCarro', a.texto); }
    if (ev.length || nuevas.length) await A.guardar();
    if (ev.some((e) => e.tipo === 'TURNO_ABIERTO')) programarAvisos();
    if ((ev.length || forzarRender) && A.user && !A.insp && !$('#modal:not(.hidden)')) render();
  };
  function programarAvisos() {
    const t = []; let id = L.turnoAt(now(), A.S.config).id;
    for (let i = 0; i < 6; i++) { id = L.nextTurnoId(id); t.push(L.turnoInfo(id, A.S.config).inicio - A.offset); }
    Native.programarCambios(t);
  }

  // ------------------------------------------------------------------ render
  const TABS = [['inicio', '🏠', 'Inicio'], ['flota', '🚒', 'Flota'], ['historial', '🕘', 'Historial'], ['indicadores', '📊', 'Indicadores'], ['mas', '☰', 'Más']];
  function render() {
    limpiarTimers();
    const app = $('#app');
    if (!A.user) { document.body.classList.add('sin-barra'); $('#tabbar').innerHTML = ''; app.innerHTML = vistaLogin(); afterLogin(); return; }
    const enInsp = A.ruta === 'insp';
    document.body.classList.toggle('sin-barra', enInsp);
    $('#tabbar').innerHTML = enInsp ? '' : TABS.map(([r, ic, t]) => `<button data-a="tab" data-x="${r}" class="${A.ruta === r || (A.p.tab === r) ? 'act' : ''}" aria-label="${t}"><span class="ic" aria-hidden="true">${ic}</span>${t}</button>`).join('');
    const V = A.VISTAS[A.ruta] || A.VISTAS.inicio;
    app.innerHTML = V();
    if (A.AFTER[A.ruta]) A.AFTER[A.ruta]();
    banner();
  }
  A.render = render;
  A.VISTAS = {}; A.AFTER = {};
  ACT.tab = (r) => { A.go(r); };

  async function banner() {
    const b = $('#banner'); let html = '';
    if (A.S && A.S.meta.horaInconsistente) html += `<div class="aviso">⏱ Hora inconsistente: los registros quedan marcados hasta confirmar la hora.</div>`;
    if (A.bateria != null && A.bateria < 0.15 && A.insp) html += `<div class="aviso rojo">🔋 Batería baja: termina y firma pronto.</div>`;
    if (A.espacioBajo && A.user && A.user.rol === 'ADMIN') html += `<div class="aviso">💾 Queda poco espacio libre (menos de 500 MB).</div>`;
    if (BUILD.debug && A.offset) html += `<div class="aviso">🧪 Reloj simulado: +${Math.round(A.offset / 3600000)} h</div>`;
    b.innerHTML = html;
  }

  // -------------------------------------------------------------- P1 ingreso
  let login = { uid: null, pin: '', fallos: 0, bloqueo: 0 };
  function vistaLogin() {
    const us = A.S.usuarios.filter((u) => u.activo);
    const bloqueado = login.bloqueo > Date.now();
    return `<h1 style="text-align:center">🚒 CheckCarro Bomberos</h1>
      <p class="sm" style="text-align:center">Toca tu nombre y escribe tu PIN de 4 dígitos</p>
      <div class="usuarios" role="list">${us.map((u) => `<button role="listitem" data-a="loginSel" data-x="${u.id}" class="${login.uid === u.id ? 'sel' : ''}" aria-label="${esc(u.nombre)}, ${ROLES[u.rol]}">${esc(u.nombre)}<small>${ROLES[u.rol]}</small></button>`).join('')}</div>
      ${login.uid ? `<div class="pin-dots" aria-label="${login.pin.length} de 4 dígitos">${[0, 1, 2, 3].map((i) => `<span class="${i < login.pin.length ? 'on' : ''}"></span>`).join('')}</div>
      ${bloqueado ? `<p class="card" style="text-align:center">Demasiados intentos. Espera <b id="lockT">60</b> s.</p>` : ''}
      <div class="teclado">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-a="pin" data-x="${n}" ${bloqueado ? 'disabled' : ''}>${n}</button>`).join('')}
      <button data-a="pin" data-x="borrar" aria-label="Borrar">⌫</button><button data-a="pin" data-x="0" ${bloqueado ? 'disabled' : ''}>0</button><button data-a="pin" data-x="limpiar" aria-label="Limpiar">✕</button></div>` : ''}
      <p class="sm" style="text-align:center;margin-top:20px">Versión ${esc(BUILD.version)} · 100 % sin internet</p>`;
  }
  function afterLogin() {
    if (login.bloqueo > Date.now()) {
      const t = setInterval(() => { const s = Math.ceil((login.bloqueo - Date.now()) / 1000); if (s <= 0) { clearInterval(t); render(); } else if ($('#lockT')) $('#lockT').textContent = s; }, 500);
    }
  }
  ACT.loginSel = (id) => { login.uid = id; login.pin = ''; render(); };
  ACT.pin = async (k) => {
    Native.haptic();
    if (k === 'borrar') login.pin = login.pin.slice(0, -1); else if (k === 'limpiar') login.pin = ''; else if (login.pin.length < 4) login.pin += k;
    if (login.pin.length === 4) {
      const u = A.usuario(login.uid);
      if (await A.verificarPin(u, login.pin)) {
        A.user = u; login = { uid: null, pin: '', fallos: 0, bloqueo: 0 }; A.ultimaAct = Date.now();
        A.audit('INGRESO', 'Usuario', u.id); await A.guardar();
        const borrador = A.S.inspecciones.find((i) => i.estado === 'EN_CURSO');
        A.go('inicio');
        if (borrador) ofrecerRetomar(borrador);
        return;
      }
      login.fallos++; login.pin = '';
      if (login.fallos >= 5) { login.bloqueo = Date.now() + 60000; login.fallos = 0; }
      A.toast('PIN incorrecto');
    }
    render();
  };
  A.logout = () => { A.audit('SALIDA', 'Usuario', A.user && A.user.id); A.guardar(); A.user = null; A.insp = null; A.cerrarModal(); render(); };
  ACT.logout = A.logout;

  /** Pide PIN de un usuario con alguno de los roles indicados. Devuelve el usuario o null. */
  A.pedirPin = (roles, titulo) => new Promise((resolve) => {
    const us = A.S.usuarios.filter((u) => u.activo && roles.includes(u.rol));
    let sel = us.length === 1 ? us[0].id : null, pin = '';
    const pintar = () => {
      A.modal(`<h2>${esc(titulo)}</h2><div class="usuarios">${us.map((u) => `<button data-u="${u.id}" class="${sel === u.id ? 'sel' : ''}">${esc(u.nombre)}<small>${ROLES[u.rol]}</small></button>`).join('')}</div>
        <div class="pin-dots">${[0, 1, 2, 3].map((i) => `<span class="${i < pin.length ? 'on' : ''}"></span>`).join('')}</div>
        <div class="teclado">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '⌫', 0, '✕'].map((n) => `<button data-k="${n}">${n}</button>`).join('')}</div>
        <button class="btn block sec" style="margin-top:12px" id="pinCancel">Cancelar</button>`);
      document.querySelectorAll('#modal [data-u]').forEach((b) => (b.onclick = () => { sel = b.dataset.u; pintar(); }));
      document.querySelectorAll('#modal [data-k]').forEach((b) => (b.onclick = async () => {
        Native.haptic(); const k = b.dataset.k;
        if (!sel) return A.toast('Primero toca un nombre');
        if (k === '⌫') pin = pin.slice(0, -1); else if (k === '✕') pin = ''; else pin += k;
        if (pin.length === 4) {
          const u = A.usuario(sel);
          if (await A.verificarPin(u, pin)) { A.cerrarModal(); resolve(u); return; }
          A.toast('PIN incorrecto'); pin = '';
        }
        pintar();
      }));
      $('#pinCancel').onclick = () => { A.cerrarModal(); resolve(null); };
    };
    if (!us.length) { A.toast('No hay usuarios con ese rol'); resolve(null); return; }
    pintar();
  });

  // ---------------------------------------------------------------- P2 Inicio
  function iconoSync() {
    const pend = A.S.colaSync.length;
    if (!A.online) return { ic: '☁̸', t: 'Sin conexión. Todo se guarda en el teléfono.' };
    if (pend) return { ic: `⏱${pend}`, t: `${pend} registros pendientes de envío` };
    return { ic: '☁✓', t: 'Sincronización al día' };
  }
  A.encabezado = (titulo) => {
    const c = A.S.config; const t = L.turnoAt(now(), c); const s = iconoSync();
    return `<div class="top"><div><div class="t1">${esc(titulo || c.nombreCompania)}</div><div class="t2">${L.fmtFecha(now())} · Turno ${t.tipo === 'DIA' ? 'Día ☀' : 'Noche ☾'} · ${esc(A.user.nombre)}</div></div>
      <button class="sync" data-a="syncInfo" aria-label="${esc(s.t)}">${s.ic}</button></div>`;
  };
  ACT.syncInfo = () => { A.toast(iconoSync().t); if (A.sync) A.sync(); };

  A.VISTAS.inicio = function () {
    const S = A.S; const c = S.config; const T = S.turnos[L.turnoAt(now(), c).id] || {};
    const unidades = S.unidades.filter((u) => u.activo && !u.baja);
    const pend = unidades.map((u) => ({ u, p: L.pendienteUnidad(S, u, now(), c), e: L.estadoUnidad(S, u, now(), c) }));
    const misAlertas = S.alertas.filter((a) => !a.leida && (a.para === 'TODOS' || a.para === A.user.rol || (a.para === 'CAPITAN' && A.user.rol === 'COMANDANCIA') || A.user.rol === 'ADMIN')).slice(-5).reverse();
    const rCia = L.getRacha(S, 'COMPANIA', c.compania);
    const insignias = S.insignias.filter((i) => !i.privada).slice(-3).reverse();
    const reemplazos = S.reemplazos.filter((r) => !r.asignado);
    const fichas = S.fichas.filter((f) => f.estado !== 'LIBERADO');
    const porAutorizar = pend.filter((x) => x.e.apto === 'PENDIENTE');
    return `${A.encabezado()}
      ${A.user.rol === 'TALLER' && fichas.length ? `<div class="card"><h2>🔧 Fichas de taller abiertas (${fichas.length})</h2>${fichas.map((f) => `<button class="btn block sec chico" style="margin:4px 0" data-a="verFicha" data-x="${f.id}">${esc(A.unidad(f.unidadId).numero)} · ${esc(f.estado)} · ${L.fmtFechaHora(f.fechaIngreso)}</button>`).join('')}</div>` : ''}
      <div class="card" aria-label="Inspector del día"><div class="row between"><div><div class="sm">Inspector del día</div><div style="font-size:22px;font-weight:800">${esc(A.nombre(T.inspectorId))}</div>
        <div class="sm">Verificador: <b>${esc(A.nombre(T.verificadorId))}</b></div></div><button class="btn chico sec" data-a="cambiarInspector">Cambiar</button></div></div>
      <button class="btn btn-qr" data-a="escanear" aria-label="Escanear código QR del carro">▣ ESCANEAR QR</button>
      ${reemplazos.map((r) => `<div class="card sem-ROJO franja"><b>Reemplazo de ${esc(A.unidad(r.unidadId).numero)}</b><div class="cuenta" data-cuenta="${r.solicitado + c.reemplazoMin * 60000}">--:--</div>${['COMANDANCIA', 'ADMIN', 'CAPITAN'].includes(A.user.rol) ? `<button class="btn block" data-a="asignarReemplazo" data-x="${r.id}">Asignar reemplazo</button>` : ''}</div>`).join('')}
      ${misAlertas.length ? `<h2>Avisos</h2>${misAlertas.map((a) => `<div class="card ${a.tipo === 'ROJA' ? 'sem-ROJO franja' : ''}"><div class="row between"><div>${a.tipo === 'RECONOCIMIENTO' ? '🏅 ' : a.tipo === 'ROJA' ? '✕ ' : '• '}${esc(a.texto)}<div class="sm">${L.fmtFechaHora(a.fecha)}</div></div><button class="link" data-a="leerAlerta" data-x="${a.id}">Visto</button></div></div>`).join('')}` : ''}
      ${porAutorizar.length && ['CAPITAN', 'ADMIN'].includes(A.user.rol) ? `<h2>Esperan tu autorización</h2>${porAutorizar.map((x) => `<button class="btn block sec" style="margin:4px 0" data-a="capitan" data-x="${x.e.inspeccion.id}">${esc(x.u.numero)} · ${L.SEMAFORO_TXT[x.e.color].titulo}</button>`).join('')}` : ''}
      <h2>Pendientes de este turno</h2>
      ${pend.length ? pend.map(({ u, p, e }) => `<div class="card franja sem-${e.color}" role="button" tabindex="0" data-a="abrirUnidad" data-x="${u.id}" aria-label="${esc(u.numero)}: ${p}">
        <div class="row between"><div><span style="font-size:24px;font-weight:900">${TIPO_IC[u.tipo]} ${esc(u.numero)}</span> <span class="sm">${esc(u.patente)}</span><div>${p === 'Al día' ? '✓ Al día' : '• ' + p}</div></div>${A.semChip(e.color)}</div></div>`).join('') : '<p class="vacio">No hay carros registrados. El administrador puede agregarlos en Más → Administración.</p>'}
      <h2>Rachas</h2>
      <div class="card"><div class="row between"><div>🔥 Compañía con todo al día<div class="sm">Récord: ${rCia.record} días</div></div><div class="kpi">${rCia.actual}</div></div>
        ${rCia.estado === 'PAUSA' ? '<div class="sm">En pausa (no suma ni se corta)</div>' : ''}
        ${unidades.map((u) => { const r = L.getRacha(S, 'CARRO', u.id); return `<div class="row between" style="margin-top:6px"><span>${TIPO_IC[u.tipo]} ${esc(u.numero)} sin fallas sorpresivas</span><b>${r.actual} días</b></div>`; }).join('')}
        ${insignias.map((i) => `<div style="margin-top:8px">🏅 ${esc(i.texto)}</div>`).join('')}</div>`;
  };
  A.AFTER.inicio = function () { cuentas(); };
  function cuentas() {
    const upd = () => document.querySelectorAll('[data-cuenta]').forEach((el) => {
      const ms = +el.dataset.cuenta - now(); const neg = ms < 0; const s = Math.abs(Math.floor(ms / 1000));
      el.textContent = `${neg ? '+' : ''}${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; el.style.color = neg ? 'var(--rojo)' : '';
    });
    upd(); setTimer(upd, 1000);
  }
  A.cuentas = cuentas;
  ACT.leerAlerta = (id) => { const a = A.S.alertas.find((x) => x.id === id); if (a) a.leida = true; A.guardar(); render(); };
  ACT.cambiarInspector = async () => {
    const cap = await A.pedirPin(['CAPITAN', 'ADMIN'], 'PIN del capitán para cambiar la dupla');
    if (!cap) return;
    const T = A.S.turnos[L.turnoAt(now(), A.S.config).id]; const us = A.S.usuarios.filter((u) => u.activo && !['ADMIN', 'TALLER', 'COMANDANCIA'].includes(u.rol));
    const opt = (sel) => us.map((u) => `<option value="${u.id}" ${u.id === sel ? 'selected' : ''}>${esc(u.nombre)} (${ROLES[u.rol]})</option>`).join('');
    A.modal(`<h2>Inspector del día</h2><label>Inspector (lee)</label><select id="ciI">${opt(T.inspectorId)}</select>
      <label>Verificador (verifica)</label><select id="ciV">${opt(T.verificadorId)}</select>
      <label>Marcar ausente (salta en la rotación)</label>${us.map((u) => `<label class="row"><input type="checkbox" style="width:32px;min-height:32px" data-aus="${u.id}" ${u.ausente ? 'checked' : ''}> ${esc(u.nombre)}</label>`).join('')}
      <div class="grid2" style="margin-top:14px"><button class="btn sec" data-a="cerrarModal">Cancelar</button><button class="btn" id="ciOk">Guardar</button></div>`);
    $('#ciOk').onclick = async () => {
      const antes = { i: T.inspectorId, v: T.verificadorId };
      T.inspectorId = $('#ciI').value; T.verificadorId = $('#ciV').value;
      if (T.inspectorId === T.verificadorId) return A.toast('Nadie inspecciona solo: elige dos personas distintas');
      document.querySelectorAll('[data-aus]').forEach((c) => { A.usuario(c.dataset.aus).ausente = c.checked; });
      A.audit('CAMBIO_INSPECTOR', 'Turno', T.id, antes, { i: T.inspectorId, v: T.verificadorId, capitan: cap.id });
      await A.guardar(); A.cerrarModal(); render();
    };
  };

  // ----------------------------------------------------------------- P3 Flota
  A.VISTAS.flota = function () {
    const S = A.S; const f = A.p.filtro || 'TODOS';
    const lista = S.unidades.filter((u) => u.activo && !u.baja).map((u) => ({ u, e: L.estadoUnidad(S, u, now()) })).filter((x) => f === 'TODOS' || x.e.color === f);
    return `${A.encabezado('Flota')}
      <div class="row wrap">${['TODOS', 'VERDE', 'AMARILLO', 'ROJO', 'GRIS'].map((k) => `<button class="btn chico ${f === k ? '' : 'sec'}" data-a="filtroFlota" data-x="${k}">${k === 'TODOS' ? 'Todos' : L.SEMAFORO_TXT[k].titulo}</button>`).join('')}</div>
      <div class="grid-flota">${lista.length ? lista.map(({ u, e }) => {
        const r = L.getRacha(S, 'CARRO', u.id);
        const apto = e.apto === true ? 'APTO' : e.apto === false ? 'NO APTO' : e.apto === 'AVISO' ? 'Sale solo con aviso' : 'Pendiente de autorización';
        return `<div class="card franja sem-${e.color}" role="button" tabindex="0" data-a="abrirUnidad" data-x="${u.id}" aria-label="${esc(u.numero)} ${apto}">
          <div class="row between"><div class="unidad-num">${TIPO_IC[u.tipo]} ${esc(u.numero)}</div>${A.semChip(e.color)}</div>
          <div class="row between"><span>${esc(u.patente)} · ${esc(A.CH.tipos[u.tipo])}</span><b style="font-size:20px">${apto}</b></div>
          <div class="sm">${esc(e.motivo)}${e.vencido ? ` · último: ${L.SEMAFORO_TXT[e.vencido].titulo} (vencido)` : ''}</div>
          <div class="sm">Última inspección: ${u.ultimaInspeccion ? L.fmtFechaHora(u.ultimaInspeccion) : '—'} · 🔥 ${r.actual} días de racha</div></div>`;
      }).join('') : '<p class="vacio">No hay carros con ese estado.</p>'}</div>`;
  };
  ACT.filtroFlota = (k) => A.go('flota', { filtro: k });

  ACT.abrirUnidad = (id) => {
    const u = A.unidad(id); const e = L.estadoUnidad(A.S, u, now()); const p = L.pendienteUnidad(A.S, u, now());
    const draft = A.S.inspecciones.filter((i) => i.unidadId === id && (i.estado === 'EN_CURSO' || i.estado === 'INTERRUMPIDA')).pop();
    const fichas = L.fichasAbiertas(A.S, id);
    A.modal(`<div class="row between"><h2>${TIPO_IC[u.tipo]} ${esc(u.numero)} · ${esc(u.patente)}</h2>${A.semChip(e.color)}</div><p>${esc(e.motivo)}</p>
      ${draft ? `<button class="btn block warn" data-a="retomar" data-x="${draft.id}">↻ Retomar inspección guardada</button>` : ''}
      <div style="display:grid;gap:10px;margin-top:10px">
      ${u.postPendiente ? `<button class="btn block peligro" data-a="iniciar" data-x="${id}|POST">Post-emergencia (obligatoria)</button>` : ''}
      <button class="btn block" data-a="iniciar" data-x="${id}|${u.requiereReforzada ? 'REFORZADA' : 'RONDA'}">${u.requiereReforzada ? 'Reinspección reforzada' : 'Ronda de inicio de turno'}${p === 'Al día' ? ' (nueva)' : ''}</button>
      <button class="btn block sec" data-a="salidaEmergencia" data-x="${id}">🚨 Salida a emergencia</button>
      ${e.apto === 'PENDIENTE' ? `<button class="btn block ok" data-a="capitan" data-x="${e.inspeccion.id}">Decisión del capitán</button>` : ''}
      ${e.color === 'ROJO' && e.ultima ? `<button class="btn block sec" data-a="capitan" data-x="${e.ultima.id}">Decisión del capitán (rojo)</button>` : ''}
      ${fichas.map((f) => `<button class="btn block sec" data-a="verFicha" data-x="${f.id}">Ver ficha de taller (${esc(f.estado)})</button>`).join('')}
      <button class="btn block sec" data-a="historialUnidad" data-x="${id}">Historial</button>
      <button class="btn block gris" data-a="cerrarModal">Cerrar</button></div>`);
  };
  ACT.historialUnidad = (id) => { A.cerrarModal(); A.go('historial', { unidadId: id }); };
  ACT.retomar = (id) => { A.cerrarModal(); abrirInspeccion(A.S.inspecciones.find((i) => i.id === id)); };
  function ofrecerRetomar(ins) {
    const u = A.unidad(ins.unidadId);
    A.modal(`<h2>Hay una inspección guardada</h2><p>${esc(MOMENTO_TXT[ins.momento])} de la ${esc(u.numero)}, iniciada a las ${L.fmtHora(ins.horaInicio)}.</p>
      <div class="grid2"><button class="btn sec" data-a="cerrarModal">Después</button><button class="btn" data-a="retomar" data-x="${ins.id}">Retomar</button></div>`);
  }

  ACT.salidaEmergencia = async (id) => {
    const u = A.unidad(id); const e = L.estadoUnidad(A.S, u, now());
    A.cerrarModal();
    if (e.apto === false) {
      const ok = await A.confirmar(`La ${u.numero} está NO APTO (${e.motivo}). Solo el capitán puede forzar la salida con firma y motivo. ¿Continuar?`, 'Ir a decisión del capitán', 'Volver');
      if (ok) ACT.capitan((e.ultima || {}).id, id);
      return;
    }
    if (e.apto === 'AVISO') {
      const ok = await A.confirmar(`La ${u.numero} no tiene inspección vigente en este turno. Puede salir con aviso y queda registrado.`, 'Salir con aviso', 'Volver');
      if (!ok) return;
      A.audit('SALIDA_SIN_INSPECCION', 'Unidad', id);
    }
    L.registrarSalida(A.S, id, now(), { sinInspeccion: e.apto === 'AVISO', usuarioId: A.user.id });
    await A.guardar();
    nuevaInspeccion(u, 'EMERGENCIA');
  };

  // -------------------------------------------------------------- escaneo QR
  ACT.escanear = async () => {
    Native.haptic();
    const t0 = performance.now();
    const r = await Native.scanQR();
    if (!r) return;
    if (r.error) { elegirCarro(r.error === 'sin-escaner' ? 'Este equipo no tiene escáner. Elige el carro de la lista.' : `No se pudo leer: ${r.error}`); return; }
    const u = buscarPorQR(r.texto);
    if (!u) return elegirCarro('Carro no registrado');
    A.audit('ESCANEO_QR', 'Unidad', u.id, null, { ms: Math.round(performance.now() - t0) });
    iniciarPorUnidad(u);
  };
  function buscarPorQR(texto) {
    let j = null; try { j = JSON.parse(texto); } catch (e) { /* texto simple */ }
    const S = A.S;
    if (j) return S.unidades.find((u) => u.activo && !u.baja && ((j.patente && u.patente.toUpperCase() === String(j.patente).toUpperCase()) || (j.unidad && u.numero === j.unidad && (!j.cia || u.compania === String(j.cia)))));
    return S.unidades.find((u) => u.codigoQR === texto || u.patente.toUpperCase() === String(texto).trim().toUpperCase());
  }
  A.buscarPorQR = buscarPorQR;
  function elegirCarro(titulo) {
    const us = A.S.unidades.filter((u) => u.activo && !u.baja);
    A.modal(`<h2>${esc(titulo)}</h2><p>Elige el carro de la lista o escribe la patente.</p>
      ${us.map((u) => `<button class="btn block sec" style="margin:6px 0" data-a="elegido" data-x="${u.id}">${TIPO_IC[u.tipo]} ${esc(u.numero)} · ${esc(u.patente)}</button>`).join('')}
      <label for="patIn">Patente</label><div class="row"><input id="patIn" autocapitalize="characters" placeholder="ABCD12"><button class="btn" id="patOk">Buscar</button></div>
      <button class="btn block gris" style="margin-top:12px" data-a="cerrarModal">Cancelar</button>`);
    $('#patOk').onclick = () => { const u = buscarPorQR($('#patIn').value); if (!u) return A.toast('No hay un carro con esa patente'); A.cerrarModal(); iniciarPorUnidad(u); };
  }
  ACT.elegirCarro = () => elegirCarro('Elegir carro');
  ACT.elegido = (id) => { A.cerrarModal(); iniciarPorUnidad(A.unidad(id)); };
  function iniciarPorUnidad(u) {
    const draft = A.S.inspecciones.filter((i) => i.unidadId === u.id && (i.estado === 'EN_CURSO' || i.estado === 'INTERRUMPIDA')).pop();
    if (draft) {
      A.modal(`<h2>${esc(u.numero)}: hay una inspección guardada</h2><p>${esc(MOMENTO_TXT[draft.momento])}, iniciada ${L.fmtFechaHora(draft.horaInicio)}${draft.estado === 'INTERRUMPIDA' ? ' (quedó interrumpida por inactividad)' : ''}.</p>
        <div style="display:grid;gap:10px"><button class="btn block" data-a="retomar" data-x="${draft.id}">Retomar</button><button class="btn block sec" id="nueva">Empezar de nuevo</button></div>`);
      $('#nueva').onclick = async () => { if (draft.estado === 'EN_CURSO') draft.estado = 'INTERRUMPIDA'; A.audit('BORRADOR_DESCARTADO', 'Inspeccion', draft.id); await A.guardar(); A.cerrarModal(); iniciarPorUnidad2(u); };
      return;
    }
    iniciarPorUnidad2(u);
  }
  function iniciarPorUnidad2(u) {
    if (u.postPendiente) return nuevaInspeccion(u, 'POST');
    const p = L.pendienteUnidad(A.S, u, now());
    if (p === 'Ronda pendiente' || p === 'Reinspección reforzada') return nuevaInspeccion(u, u.requiereReforzada ? 'REFORZADA' : 'RONDA');
    ACT.abrirUnidad(u.id);
  }
  ACT.iniciar = (x) => { const [id, m] = x.split('|'); A.cerrarModal(); nuevaInspeccion(A.unidad(id), m); };

  // -------------------------------------------------------- inspección
  function nuevaInspeccion(u, momento, extra) {
    const S = A.S; const c = S.config;
    const turnoId = (momento === 'RONDA' || momento === 'REFORZADA') ? L.turnoParaRonda(S, u.id, now(), c) : L.turnoAt(now(), c).id;
    const T = S.turnos[turnoId] || {};
    const ins = Object.assign({
      id: L.uuid(), unidadId: u.id, turnoId, momento, estado: 'EN_CURSO', fecha: now(), horaInicio: now(), horaFin: null,
      kmSalida: null, kmRetorno: null, clave: '', dotacion: momento === 'EMERGENCIA' || momento === 'POST' ? 4 : 2,
      inspectorId: T.inspectorId || A.user.id, verificadorId: T.verificadorId || null,
      firmaInspector: null, firmaVerificador: null, estadoSemaforo: null, autorizadoPorId: null, firmaCapitan: null,
      salidaForzada: false, motivoSalidaForzada: null, transcritaDeCartilla: false, horaInconsistente: S.meta.horaInconsistente,
      observaciones: '', sincronizado: false, deviceId: S.meta.deviceId, respuestas: {}, pos: { vista: 'encabezado', idx: 0 }, zonas: {}, secciones: {},
    }, extra || {});
    if (momento === 'EMERGENCIA' || momento === 'POST') { ins.inspectorId = A.user.id; ins.verificadorId = null; }
    S.inspecciones.push(ins);
    A.audit('INICIO_INSPECCION', 'Inspeccion', ins.id, null, { momento, unidad: u.numero });
    A.guardar();
    abrirInspeccion(ins);
  }
  A.nuevaInspeccion = nuevaInspeccion;
  function abrirInspeccion(ins) {
    if (ins.estado === 'INTERRUMPIDA') { ins.estado = 'EN_CURSO'; A.audit('RETOMA', 'Inspeccion', ins.id); }
    A.insp = ins; const u = A.unidad(ins.unidadId);
    A.items = A.pauta(u.tipo, ins.momento);
    A.idx = (ins.pos && ins.pos.idx) || 0; A.vista = (ins.pos && ins.pos.vista) || 'encabezado';
    A.go('insp');
  }
  A.abrirInspeccion = abrirInspeccion;
  function pos(vista, idx) { A.vista = vista; if (idx != null) A.idx = idx; A.insp.pos = { vista: A.vista, idx: A.idx }; A.guardarInsp(); render(); }
  A.pos = pos;
  const esEmerg = () => A.insp.momento === 'EMERGENCIA' || A.insp.momento === 'POST';

  A.VISTAS.insp = function () {
    if (!A.insp) return A.VISTAS.inicio();
    if (esEmerg() && A.vista === 'item') A.vista = 'emergencia';
    return ({ encabezado: vistaEncabezado, item: vistaItem, resumenZona: vistaResumenZona, firmas: vistaFirmas, resultado: vistaResultado, emergencia: A.vistaEmergencia })[A.vista]();
  };
  A.AFTER.insp = function () {
    if (A.vista === 'item') { timerZona(); }
    if (A.vista === 'firmas') { A.montarFirmas(); }
    if (A.vista === 'emergencia' && A.afterEmergencia) A.afterEmergencia();
  };
  function cabeceraInsp(titulo) {
    const u = A.unidad(A.insp.unidadId);
    return `<div class="row between" style="margin-bottom:6px"><button class="btn chico sec" data-a="salirInsp" aria-label="Salir de la inspección">← Salir</button>
      <div style="text-align:right"><b>${TIPO_IC[u.tipo]} ${esc(u.numero)}</b> · ${esc(u.patente)}<div class="sm">${esc(titulo || MOMENTO_TXT[A.insp.momento])}${A.insp.transcritaDeCartilla ? ' · transcrita' : ''}</div></div></div>`;
  }
  A.cabeceraInsp = cabeceraInsp;
  ACT.salirInsp = async () => {
    if (A.vista === 'resultado' || (A.insp && A.insp.estado === 'CERRADA')) { A.insp = null; A.go('inicio'); return; }
    if (await A.confirmar('¿Salir? Tu avance queda guardado', 'Salir', 'Seguir')) { await A.guardarInsp(); A.insp = null; A.go('inicio'); }
  };

  // P4 Encabezado
  function vistaEncabezado() {
    const i = A.insp; const u = A.unidad(i.unidadId); const T = A.S.turnos[i.turnoId] || {};
    const personas = A.S.usuarios.filter((x) => x.activo && !['ADMIN'].includes(x.rol));
    const opt = (sel) => `<option value="">—</option>` + personas.map((x) => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.nombre)} (${ROLES[x.rol]})</option>`).join('');
    const emerg = esEmerg();
    return `${cabeceraInsp()}<h1>Encabezado</h1>
      <div class="card"><div class="grid2"><div><div class="sm">Compañía</div><b>${esc(u.compania)}ª</b></div><div><div class="sm">Unidad</div><b>${esc(u.numero)}</b></div>
      <div><div class="sm">Patente</div><b>${esc(u.patente)}</b></div><div><div class="sm">Tipo</div><b>${esc(A.CH.tipos[u.tipo])}</b></div>
      <div><div class="sm">Fecha y hora</div><b>${L.fmtFechaHora(i.horaInicio)}</b></div><div><div class="sm">Turno</div><b>${T.tipo === 'NOCHE' ? 'Noche' : 'Día'} (${esc(i.turnoId)})</b></div></div></div>
      ${i.momento === 'REFORZADA' ? '<div class="card sem-AMARILLO franja"><b>Reinspección reforzada</b>: carro detenido o liberado por el taller. Pon énfasis en fugas, niveles y chasis. Tiempo de referencia ≈ 12 min.</div>' : ''}
      ${emerg ? `<label for="hClave">Clave / N.º de parte</label><input id="hClave" value="${esc(i.clave)}">` : ''}
      <label for="hInsp">${emerg ? 'Conductor o maquinista' : 'Inspector (lee)'}</label><select id="hInsp">${opt(i.inspectorId)}</select>
      <label for="hVer">${emerg ? 'Oficial a cargo' : 'Verificador (verifica)'}</label><select id="hVer">${opt(i.verificadorId)}</select>
      <label for="hKm">${i.momento === 'POST' ? 'Km de retorno' : 'Km'}</label><input id="hKm" inputmode="numeric" pattern="[0-9]*" value="${esc(i.momento === 'POST' ? (i.kmRetorno || '') : (i.kmSalida || ''))}" placeholder="Último: ${u.ultimoKm || '—'}">
      <div id="kmAviso" class="sm"></div>
      <label>Dotación (N.º)</label><div class="row"><button class="btn" data-a="dot" data-x="-1" aria-label="Restar uno">−</button><div class="kpi grow" style="text-align:center" id="dotV">${i.dotacion}</div><button class="btn" data-a="dot" data-x="1" aria-label="Sumar uno">+</button></div>
      <button class="btn block" style="margin-top:18px" data-a="empezar">${emerg ? 'Abrir checklist' : 'Comenzar ronda'} →</button>`;
  }
  ACT.dot = (d) => { A.insp.dotacion = Math.max(1, A.insp.dotacion + +d); $('#dotV').textContent = A.insp.dotacion; Native.haptic(); };
  ACT.empezar = () => {
    const i = A.insp; const u = A.unidad(i.unidadId);
    i.inspectorId = $('#hInsp').value || null; i.verificadorId = $('#hVer').value || null;
    if (!i.inspectorId || !i.verificadorId) return A.toast('Elige a las dos personas: nadie inspecciona solo');
    if (i.inspectorId === i.verificadorId) return A.toast('El lector y el verificador deben ser personas distintas');
    const km = parseInt($('#hKm').value, 10);
    if (!isNaN(km)) {
      if (u.ultimoKm && km < u.ultimoKm && !A._kmOk) { $('#kmAviso').innerHTML = `<b style="color:var(--rojo)">El km es menor que el último registrado (${u.ultimoKm}). Revísalo; si está bien, toca de nuevo.</b>`; A._kmOk = true; return; }
      if (i.momento === 'POST') i.kmRetorno = km; else i.kmSalida = km;
    }
    A._kmOk = false;
    if ($('#hClave')) i.clave = $('#hClave').value;
    if (!i.zonas.Z1) i.zonas.Z1 = { inicio: now() };
    pos(esEmerg() ? 'emergencia' : 'item', A.idx || 0);
  };

  // P5 Ronda
  const ZONAS = () => A.CH.zonas;
  function diagrama(zonaAct) {
    const hechas = new Set(Object.entries(A.insp.zonas).filter(([, z]) => z.confirmada).map(([k]) => k));
    const f = (z) => (z === zonaAct ? 'var(--acento)' : hechas.has(z) ? 'var(--verde)' : 'var(--borde)');
    return `<svg class="diagrama" viewBox="0 0 200 150" role="img" aria-label="Diagrama del carro visto desde arriba, zona activa ${esc(zonaAct)}">
      <rect x="70" y="4" width="60" height="16" rx="4" fill="${f('Z2')}"/><text x="100" y="16" font-size="9" text-anchor="middle">Z2 Frontal</text>
      <rect x="70" y="22" width="60" height="26" rx="4" fill="${f('Z1')}"/><text x="100" y="39" font-size="9" text-anchor="middle">Z1 Cabina</text>
      <rect x="70" y="50" width="60" height="76" rx="2" fill="${f('Z6')}"/><text x="100" y="90" font-size="9" text-anchor="middle">Z6 Compart.</text>
      <rect x="54" y="22" width="14" height="104" rx="3" fill="${f('Z3')}"/><text x="61" y="140" font-size="8" text-anchor="middle">Z3</text>
      <rect x="132" y="22" width="14" height="104" rx="3" fill="${f('Z5')}"/><text x="139" y="140" font-size="8" text-anchor="middle">Z5</text>
      <rect x="70" y="128" width="60" height="16" rx="4" fill="${f('Z4')}"/><text x="100" y="140" font-size="9" text-anchor="middle">Z4 Trasera</text></svg>`;
  }
  function vistaItem() {
    const it = A.items[A.idx]; if (!it) return vistaFirmas();
    const z = ZONAS().find((x) => x.id === it.zona); const zi = ZONAS().indexOf(z);
    const r = A.insp.respuestas[it.id];
    const enfasis = A.insp.momento === 'REFORZADA' && [8, 10].includes(it.numero);
    return `${cabeceraInsp()}
      <div class="progreso" aria-label="Zona ${zi + 1} de 6">${ZONAS().map((x, k) => `<div class="${k < zi ? 'hecha' : k === zi ? 'act' : ''}"></div>`).join('')}</div>
      <div class="zona-head"><h2 style="margin:4px 0">${esc(z.id)} · ${esc(z.nombre)}</h2><span class="timer" id="timer" aria-label="Tiempo en la zona">00:00</span></div>
      ${diagrama(it.zona)}
      <div class="card">
        <div class="row between"><b>Ítem ${A.idx + 1} de ${A.items.length}</b>${it.critico ? '<span class="estrella" aria-label="Ítem crítico">★ CRÍTICO</span>' : ''}</div>
        ${enfasis ? '<div class="badge amar">Énfasis de la reinspección reforzada</div>' : ''}
        <div class="item-txt">${esc(it.texto)}</div>
        <div class="refs"><button data-a="zoom" data-x="${esc(it.fotoBienUri)}" aria-label="Ver foto de referencia: bien"><img src="${esc(it.fotoBienUri)}" alt="Referencia: bien"></button>
          <button data-a="zoom" data-x="${esc(it.fotoMalUri)}" aria-label="Ver foto de referencia: mal"><img src="${esc(it.fotoMalUri)}" alt="Referencia: mal"></button></div>
        <details><summary>Ver criterios Bueno / Regular / Malo</summary>
          <div class="criterio sem-VERDE"><b>Bueno:</b> ${esc(it.criterioBueno)}</div>
          <div class="criterio sem-AMARILLO"><b>Regular:</b> ${esc(it.criterioRegular)}</div>
          <div class="criterio sem-ROJO"><b>Malo:</b> ${esc(it.criterioMalo)}</div></details>
        ${r && r.valor !== 'B' ? `<div class="sm">Registrado: ${r.valor === 'R' ? 'Regular' : 'Malo'}${r.fotoKey ? ' · con foto' : ''}${r.observacion ? ' · ' + esc(r.observacion) : ''}</div>` : ''}
      </div>
      <div class="bmr"><button class="b ${r && r.valor === 'B' ? 'marcado' : ''}" data-a="calificar" data-x="B" aria-label="Bueno">✓<br>BUENO</button>
        <button class="r ${r && r.valor === 'R' ? 'marcado' : ''}" data-a="calificar" data-x="R" aria-label="Regular">!<br>REGULAR</button>
        <button class="m ${r && r.valor === 'M' ? 'marcado' : ''}" data-a="calificar" data-x="M" aria-label="Malo">✕<br>MALO</button></div>
      <div class="row between" style="margin-top:10px"><button class="btn chico sec" data-a="itemAtras" ${A.idx === 0 ? 'disabled' : ''}>← Ítem anterior</button>
        ${r ? `<button class="btn chico sec" data-a="itemSig">Siguiente →</button>` : '<span class="sm">Califica para avanzar</span>'}</div>`;
  }
  function timerZona() {
    const it = A.items[A.idx]; const z = ZONAS().find((x) => x.id === it.zona);
    if (!A.insp.zonas[z.id]) { A.insp.zonas[z.id] = { inicio: now() }; A.guardarInsp(); }
    const ini = A.insp.zonas[z.id].inicio; const ref = z.minutos * 60 * (A.insp.momento === 'REFORZADA' ? 12 / 9 : 1);
    const upd = () => { const el = $('#timer'); if (!el) return; const s = Math.floor((now() - ini) / 1000); el.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; el.classList.toggle('excedido', s > ref); };
    upd(); setTimer(upd, 1000);
  }
  ACT.zoom = (src) => A.modal(`<img class="zoom" src="${esc(src)}" alt="Foto ampliada"><button class="btn block" style="margin-top:10px" data-a="cerrarModal">Cerrar</button>`);
  ACT.itemAtras = () => { if (A.idx > 0) pos('item', A.idx - 1); };
  ACT.itemSig = () => avanzar();
  ACT.calificar = (v) => {
    Native.haptic();
    const it = A.items[A.idx]; const prev = A.insp.respuestas[it.id] || {};
    A.insp.respuestas[it.id] = Object.assign({}, prev, { valor: v, timestamp: now(), lector: v });
    if (v === 'B') { A.insp.respuestas[it.id].desacuerdo = prev.desacuerdo || false; A.guardarInsp(); avanzar(); }
    else { A.guardarInsp(); A.hojaFoto(it, () => { render(); }, () => avanzar()); }
  };
  function avanzar() {
    const it = A.items[A.idx]; const sig = A.items[A.idx + 1];
    if (!sig || sig.zona !== it.zona) { A.insp.zonas[it.zona] = Object.assign(A.insp.zonas[it.zona] || {}, { fin: now() }); return pos('resumenZona'); }
    pos('item', A.idx + 1);
  }

  // Resumen de zona (el verificador confirma o corrige)
  function vistaResumenZona() {
    const it = A.items[A.idx]; const z = ZONAS().find((x) => x.id === it.zona);
    const lista = A.items.filter((x) => x.zona === z.id);
    const txt = { B: '✓ Bueno', R: '! Regular', M: '✕ Malo' }; const col = { B: 'VERDE', R: 'AMARILLO', M: 'ROJO' };
    return `${cabeceraInsp()}<h1>Resumen de zona: ${esc(z.nombre)}</h1><p>Verificador (<b>${esc(A.nombre(A.insp.verificadorId))}</b>): revisa físicamente cada ítem. Si ves algo distinto, toca el ítem para corregirlo.</p>
      ${lista.map((x) => { const r = A.insp.respuestas[x.id] || {}; return `<button class="card franja sem-${col[r.valor] || 'GRIS'}" style="width:100%;text-align:left;color:var(--txt)" data-a="corregir" data-x="${x.id}">
        <div class="row between"><b>${x.critico ? '★ ' : ''}${esc(x.texto)}</b><span class="chip sem-${col[r.valor] || 'GRIS'}">${txt[r.valor] || 'Sin calificar'}</span></div>${r.desacuerdo ? '<div class="badge amar">Desacuerdo: decide el capitán</div>' : ''}</button>`; }).join('')}
      <button class="btn block ok" style="margin-top:10px" data-a="confirmoZona">✓ Confirmo zona</button>`;
  }
  ACT.corregir = (itemId) => {
    const it = A.items.find((x) => x.id === itemId); const r = A.insp.respuestas[itemId] || {};
    A.modal(`<h2>Corregir: ${esc(it.texto)}</h2><p>Lector marcó: <b>${r.lector || r.valor}</b>. ¿Qué ve el verificador?</p>
      <div class="bmr"><button class="b" data-v="B">✓<br>BUENO</button><button class="r" data-v="R">!<br>REGULAR</button><button class="m" data-v="M">✕<br>MALO</button></div>
      <button class="btn block gris" style="margin-top:12px" data-a="cerrarModal">Cancelar</button>`);
    document.querySelectorAll('#modal [data-v]').forEach((b) => (b.onclick = () => {
      const v = b.dataset.v; const d = L.aplicarDesacuerdo(r.lector || r.valor, v);
      A.insp.respuestas[itemId] = Object.assign({}, r, { valor: d.valor, desacuerdo: d.desacuerdo, verificador: v, timestamp: now() });
      A.audit('CORRECCION_VERIFICADOR', 'Respuesta', itemId, r.valor, d.valor); A.guardarInsp(); A.cerrarModal();
      const nr = A.insp.respuestas[itemId];
      if (nr.valor !== 'B' && (!nr.fotoKey || (nr.valor === 'M' && !nr.observacion))) A.hojaFoto(it, () => render(), () => render());
      else render();
    }));
  };
  ACT.confirmoZona = () => {
    const it = A.items[A.idx];
    const faltan = A.items.filter((x) => x.zona === it.zona && !A.insp.respuestas[x.id]);
    if (faltan.length) return A.toast('Hay ítems sin calificar en esta zona');
    A.insp.zonas[it.zona].confirmada = now(); A.insp.zonas[it.zona].verificadorId = A.insp.verificadorId;
    const sigIdx = A.items.findIndex((x, k) => k > A.idx && x.zona !== it.zona);
    if (sigIdx === -1) return pos('firmas');
    pos('item', sigIdx);
  };

  // P6 Foto y observación
  A.hojaFoto = (it, onCancel, onOk) => {
    const r = A.insp.respuestas[it.id]; const u = A.unidad(A.insp.unidadId);
    const fotoReq = !A.insp.transcritaDeCartilla && !esEmerg();
    const pintar = async () => {
      const foto = r.fotoKey ? await DB.getBlobData(r.fotoKey) : null;
      A.modal(`<h2>${r.valor === 'M' ? '✕ MALO' : '! REGULAR'} · ${esc(it.texto)}</h2>
        <p class="sm">Registra lo que ves. ${fotoReq ? 'La foto es obligatoria' : 'Foto opcional'}${r.valor === 'M' ? ' y la observación también.' : '; la observación es opcional.'}</p>
        ${foto ? `<img class="foto-prev" src="${foto}" alt="Foto del hallazgo">` : ''}
        <div class="grid2" style="margin:10px 0"><button class="btn block ${foto ? 'sec' : ''}" id="fCam">📷 ${foto ? 'Repetir' : 'Tomar foto'}</button><button class="btn block sec" id="fMic">🎤 Dictar</button></div>
        <label for="fObs">Observación</label><textarea id="fObs" placeholder="Describe el hallazgo">${esc(r.observacion || '')}</textarea>
        <div class="frases">${['Fuga', 'Desgaste', 'Ruido', 'Suelto', 'Roto', 'Falta'].map((f) => `<button data-f="${f}">${f}</button>`).join('')}</div>
        <div class="grid2"><button class="btn sec" id="fCancel">Cambiar calificación</button><button class="btn" id="fOk">Guardar y seguir →</button></div>`);
      const obs = $('#fObs');
      obs.oninput = () => { r.observacion = obs.value; clearTimeout(A._obsT); A._obsT = setTimeout(() => A.guardarInsp(), 400); };
      document.querySelectorAll('#modal [data-f]').forEach((b) => (b.onclick = () => { obs.value = (obs.value ? obs.value.trim() + ', ' : '') + b.dataset.f.toLowerCase(); obs.oninput(); }));
      $('#fCam').onclick = () => tomarFoto(async (dataUrl) => {
        const key = `fotos/${A.insp.id}/${it.id}_${now()}.jpg`;
        await DB.putBlob(key, dataUrl, { tipo: 'foto', inspeccionId: A.insp.id, sincronizado: false });
        r.fotoKey = key; await A.guardarInsp(); pintar();
      }, u);
      $('#fMic').onclick = () => A.dictar(obs);
      $('#fCancel').onclick = () => { A.cerrarModal(); onCancel(); };
      $('#fOk').onclick = async () => {
        r.observacion = obs.value.trim();
        if (fotoReq && !r.fotoKey) return A.toast('Toma la foto del hallazgo');
        if (r.valor === 'M' && !r.observacion) return A.toast('Escribe una observación (es obligatoria en Malo)');
        await A.guardarInsp(); A.cerrarModal(); onOk();
      };
    };
    pintar();
  };
  A.dictar = (campo) => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { campo.focus(); A.toast('Usa el micrófono del teclado para dictar (funciona sin internet si el equipo tiene el idioma descargado).', 5000); return; }
    const rec = new SR(); rec.lang = 'es-CL'; rec.interimResults = false;
    rec.onresult = (e) => { campo.value = (campo.value ? campo.value + ' ' : '') + e.results[0][0].transcript; campo.oninput && campo.oninput(); };
    rec.onerror = () => { campo.focus(); A.toast('No se pudo dictar. Usa el micrófono del teclado.'); };
    rec.start(); A.toast('Habla ahora…');
  };
  function tomarFoto(cb, u) {
    const inp = $('#camInput'); inp.value = '';
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      try { cb(await A.procesarFoto(f, `${u.numero} · ${u.patente} · ${L.fmtFechaHora(now())}`)); } catch (e) { A.toast('No se pudo procesar la foto'); }
    };
    inp.click();
  }
  /** JPEG ≤ 1280 px, calidad 80, marca de agua y fecha en EXIF. */
  A.procesarFoto = async (file, marca) => {
    const url = URL.createObjectURL(file);
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
    g.drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url);
    const fs = Math.max(16, Math.round(w / 32));
    g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, h - fs * 1.8, w, fs * 1.8);
    g.fillStyle = '#fff'; g.font = `bold ${fs}px sans-serif`; g.fillText(marca, fs * 0.6, h - fs * 0.6);
    return insertarExif(cv.toDataURL('image/jpeg', 0.8), now());
  };
  function insertarExif(dataUrl, ms) {
    const p = L.parts(ms); const pad = (n) => String(n).padStart(2, '0');
    const fecha = `${p.y}:${pad(p.m)}:${pad(p.d)} ${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}\0`;
    const bin = atob(dataUrl.split(',')[1]); const src = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) src[i] = bin.charCodeAt(i);
    const t = new Uint8Array(96); const dv = new DataView(t.buffer);
    t.set([0x4d, 0x4d, 0x00, 0x2a]); dv.setUint32(4, 8);
    dv.setUint16(8, 2);
    dv.setUint16(10, 0x0132); dv.setUint16(12, 2); dv.setUint32(14, 20); dv.setUint32(18, 56);
    dv.setUint16(22, 0x8769); dv.setUint16(24, 4); dv.setUint32(26, 1); dv.setUint32(30, 38);
    dv.setUint32(34, 0);
    dv.setUint16(38, 1); dv.setUint16(40, 0x9003); dv.setUint16(42, 2); dv.setUint32(44, 20); dv.setUint32(48, 76); dv.setUint32(52, 0);
    for (let i = 0; i < 20; i++) { t[56 + i] = fecha.charCodeAt(i); t[76 + i] = fecha.charCodeAt(i); }
    const app1 = new Uint8Array(4 + 6 + 96); app1.set([0xff, 0xe1, 0, 104, 0x45, 0x78, 0x69, 0x66, 0, 0]); app1.set(t, 10);
    let at = 2; if (src[2] === 0xff && src[3] === 0xe0) at = 4 + ((src[4] << 8) | src[5]);
    const out = new Uint8Array(src.length + app1.length); out.set(src.subarray(0, at)); out.set(app1, at); out.set(src.subarray(at), at + app1.length);
    let s = ''; for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000));
    return 'data:image/jpeg;base64,' + btoa(s);
  }

  // P7 Firmas
  function vistaFirmas() {
    const i = A.insp; const emerg = esEmerg();
    const sem = L.calcularSemaforo(A.items, i.respuestas, A.S.config);
    const desac = Object.values(i.respuestas).filter((r) => r.desacuerdo).length;
    return `${cabeceraInsp()}<h1>Firmas</h1>
      <div class="card">Resultado calculado: ${A.semChip(sem.estado)} ${sem.prioridadAlta ? '<span class="badge amar">Prioridad alta</span>' : ''}${desac ? `<div class="sm">${desac} ítem(s) con desacuerdo: decide el capitán.</div>` : ''}${!sem.completo ? `<div class="sm" style="color:var(--rojo)">Quedan ${sem.faltantes.length} ítems por calificar.</div>` : ''}</div>
      ${emerg ? `<label for="obsG">Observaciones</label><textarea id="obsG">${esc(i.observaciones)}</textarea>
        <label for="respRev">Responsable de la revisión y visto bueno</label><select id="respRev"><option value="">—</option>${A.S.usuarios.filter((u) => u.activo).map((u) => `<option value="${u.id}" ${u.id === i.responsableRevisionId ? 'selected' : ''}>${esc(u.nombre)}</option>`).join('')}</select>` : ''}
      ${['Inspector', 'Verificador'].map((rol) => `<div class="card"><div class="row between"><b>${emerg ? (rol === 'Inspector' ? 'Maquinista o conductor' : 'Oficial a cargo') : rol}: ${esc(A.nombre(i[rol === 'Inspector' ? 'inspectorId' : 'verificadorId']))}</b><button class="btn chico sec" data-a="borrarFirma" data-x="${rol}">Borrar</button></div>
        <canvas class="firma" id="firma${rol}" aria-label="Recuadro de firma ${rol}"></canvas></div>`).join('')}
      ${!emerg ? '<button class="btn block sec" data-a="volverRonda">← Volver a la ronda</button>' : '<button class="btn block sec" data-a="volverEmerg">← Volver al checklist</button>'}
      <button class="btn block ok" style="margin-top:10px" data-a="cerrarInsp">Cerrar inspección</button>`;
  }
  ACT.volverRonda = () => pos('item', A.items.length - 1);
  ACT.volverEmerg = () => pos('emergencia');
  A.montarFirmas = () => {
    for (const rol of ['Inspector', 'Verificador']) {
      const cv = $('#firma' + rol); if (!cv) continue;
      const dpr = window.devicePixelRatio || 1; const r = cv.getBoundingClientRect();
      cv.width = r.width * dpr; cv.height = r.height * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr);
      g.lineWidth = 3; g.lineCap = 'round'; g.strokeStyle = '#000';
      const key = A.insp['firma' + rol];
      if (key) DB.getBlobData(key).then((d) => { if (d) { const im = new Image(); im.onload = () => g.drawImage(im, 0, 0, r.width, r.height); im.src = d; } });
      let dib = false, trazo = false;
      const p = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
      cv.onpointerdown = (e) => { dib = true; cv.setPointerCapture(e.pointerId); g.beginPath(); g.moveTo(...p(e)); };
      cv.onpointermove = (e) => { if (!dib) return; g.lineTo(...p(e)); g.stroke(); trazo = true; };
      cv.onpointerup = async () => {
        dib = false; if (!trazo) return;
        const k = `firmas/${A.insp.id}_${rol.toLowerCase()}.png`;
        await DB.putBlob(k, cv.toDataURL('image/png'), { tipo: 'firma', inspeccionId: A.insp.id });
        A.insp['firma' + rol] = k; A.guardarInsp();
      };
    }
  };
  ACT.borrarFirma = (rol) => { const cv = $('#firma' + rol); cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); A.insp['firma' + rol] = null; A.guardarInsp(); };
  ACT.cerrarInsp = async () => {
    const i = A.insp;
    if (esEmerg()) { i.observaciones = $('#obsG').value; i.responsableRevisionId = $('#respRev').value || null; }
    const res = L.cerrarInspeccion(A.S, i, A.items, now());
    if (!res.ok) { A.modal(`<h2>Aún no se puede cerrar</h2><ul>${res.errores.map((e) => `<li>${esc(e)}</li>`).join('')}</ul><button class="btn block" data-a="cerrarModal">Entendido</button>`); return; }
    A.audit('CIERRE_INSPECCION', 'Inspeccion', i.id, null, { semaforo: i.estadoSemaforo });
    A.encolarSync('inspeccion', i.id);
    if (res.ficha) A.encolarSync('ficha', res.ficha.id);
    i.pos = { vista: 'resultado', idx: 0 };
    A.ultimoCierre = res;
    await A.guardar(); await DB.guardarInspeccion(i);
    if (res.sorpresivas.length) A.toast('Se registró una falla sorpresiva: queda como hallazgo para aprender, sin culpas.', 5000);
    A.tick(); pos('resultado');
    if (A.sync) A.sync();
  };

  // P8 Resultado
  function vistaResultado() {
    const i = A.insp; const u = A.unidad(i.unidadId); const col = i.estadoSemaforo; const t = L.SEMAFORO_TXT[col];
    const hall = A.items.filter((x) => i.respuestas[x.id] && i.respuestas[x.id].valor !== 'B');
    const ficha = A.S.fichas.find((f) => f.inspeccionId === i.id);
    const rei = L.reiteraciones(A.S, u.id, now());
    setTimeout(async () => { for (const x of hall) { const r = i.respuestas[x.id]; if (r.fotoKey) { const d = await DB.getBlobData(r.fotoKey); const el = document.getElementById('th_' + x.id); if (el && d) el.src = d; } } }, 0);
    return `<div class="resultado sem-${col}"><div class="row between"><b>${TIPO_IC[u.tipo]} ${esc(u.numero)} · ${esc(u.patente)}</b><button class="btn chico sec" style="color:var(--ct);border-color:var(--ct)" data-a="salirInsp">Inicio</button></div>
      <div class="icono" aria-hidden="true">${t.simbolo}</div><div class="estado">${t.titulo}</div><p style="text-align:center;font-size:20px">${esc(t.detalle)}${i.prioridadAlta ? ' · PRIORIDAD ALTA' : ''}</p>
      <div class="card"><h3>Hallazgos (${hall.length})</h3>${hall.length ? hall.map((x) => { const r = i.respuestas[x.id]; return `<div class="linea-item ${rei.en30.some((e) => e.itemId === x.id) ? 'reit' : ''}"><img class="mini" id="th_${x.id}" alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">
        <div class="grow"><b>${x.critico ? '★ ' : ''}${esc(x.texto)}</b><div class="sm">${esc(x.zona || x.seccion || '')} · ${r.valor === 'M' ? 'Malo' : 'Regular'}${r.desacuerdo ? ' · desacuerdo' : ''}${r.observacion ? ' · ' + esc(r.observacion) : ''}${rei.consecutivas.includes(x.id) ? ' · REITERACIÓN' : ''}</div></div></div>`; }).join('') : '<p>Sin hallazgos. ¡Buen trabajo!</p>'}</div>
      <div style="display:grid;gap:10px">
        <button class="btn block" data-a="avisarCapitan">📣 Avisar al capitán</button>
        ${['RONDA', 'REFORZADA'].includes(i.momento) ? `<button class="btn block ok" data-a="capitan" data-x="${i.id}">Decisión del capitán</button>` : ''}
        ${ficha ? `<button class="btn block" style="background:#fff;color:var(--rojo);border-color:var(--rojo)" data-a="verFicha" data-x="${ficha.id}">Ver ficha de taller</button>` : ''}
        ${col === 'AMARILLO' && !ficha ? `<button class="btn block sec" style="background:var(--card)" data-a="fichaAPedido" data-x="${i.id}">Crear ficha de taller (a pedido)</button>` : ''}
        ${i.momento === 'EMERGENCIA' ? `<button class="btn block sec" style="background:var(--card)" data-a="iniciar" data-x="${u.id}|POST">Ir a post-emergencia</button>` : ''}
        <button class="btn block sec" style="background:var(--card)" data-a="pdfInsp" data-x="${i.id}">📄 PDF de la inspección</button></div></div>`;
  }
  ACT.avisarCapitan = async () => {
    const i = A.insp || {}; const u = A.unidad(i.unidadId); const t = L.SEMAFORO_TXT[i.estadoSemaforo];
    const hall = Object.entries(i.respuestas).filter(([, r]) => r.valor !== 'B').length;
    const texto = `CheckCarro · ${u.numero} (${u.patente}): ${t.titulo} – ${t.detalle}. ${hall} hallazgo(s). ${L.fmtFechaHora(i.horaFin || now())}.`;
    A.S.alertas.push({ id: L.uuid(), para: 'CAPITAN', texto, fecha: now(), leida: false, notificada: true, unidadId: u.id });
    Native.notificar('Aviso al capitán', texto); await A.guardar();
    if (await Native.online()) Native.compartirTexto(texto, 'Aviso al capitán'); else A.toast('Aviso guardado en el teléfono. Sin señal: muéstrale la pantalla al capitán.', 5000);
  };
  ACT.fichaAPedido = async (id) => {
    const i = A.S.inspecciones.find((x) => x.id === id); const u = A.unidad(i.unidadId); const items = A.pauta(u.tipo, i.momento);
    const hall = items.filter((x) => i.respuestas[x.id] && i.respuestas[x.id].valor !== 'B').map((x) => ({ itemId: x.id, texto: x.texto, zona: x.zona, critico: x.critico, valor: i.respuestas[x.id].valor, observacion: i.respuestas[x.id].observacion || '', fotoKey: i.respuestas[x.id].fotoKey || null }));
    const f = { id: L.uuid(), inspeccionId: id, unidadId: u.id, hallazgos: hall, criticidad: 'AMARILLO', estado: 'PENDIENTE', fechaIngreso: now(), fechaDiagnostico: null, fechaLiberacion: null };
    A.S.fichas.push(f); A.encolarSync('ficha', f.id); A.audit('FICHA_A_PEDIDO', 'FichaTaller', f.id); await A.guardar(); ACT.verFicha(f.id);
  };

  // ---------------------------------------------------- inactividad y arranque
  function vigilarSesion() {
    ['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, () => { A.ultimaAct = Date.now(); }, { passive: true }));
    setInterval(() => {
      if (A.user && Date.now() - A.ultimaAct > A.S.config.inactividadMin * 60000) { A.toast('Sesión cerrada por inactividad. Tu avance quedó guardado.', 5000); A.logout(); }
    }, 15000);
  }
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-a]'); if (!el) return;
    const fn = ACT[el.dataset.a]; if (fn) { e.preventDefault(); fn(el.dataset.x); }
  });
  document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button][data-a]')) { e.preventDefault(); e.target.click(); } });

  async function init() {
    try { A.offset = BUILD.debug ? +(localStorage.getItem('debugOffset') || 0) : 0; } catch (e) { A.offset = 0; }
    try { A.CH = await (await fetch('checklists.json')).json(); } catch (e) { $('#app').innerHTML = '<p>No se pudo cargar la pauta.</p>'; return; }
    let S = await DB.cargar();
    if (!S) { S = await semilla(); A.S = S; await A.guardar(); }
    else { const base = L.emptyState(); for (const k of Object.keys(base)) if (S[k] === undefined) S[k] = base[k]; S.config = Object.assign({}, L.DEFAULT_CONFIG, S.config); A.S = S; }
    A.online = await Native.online();
    Native.onRed(async () => { A.online = await Native.online(); if (A.online && A.sync) A.sync(); if (A.user && !A.insp) render(); });
    await A.tick();
    render();
    Native.permisosNotif(); programarAvisos();
    setInterval(() => A.tick(), 60000);
    Native.onResume(() => A.tick(true));
    Native.onBack(async () => {
      if (!$('#modal').classList.contains('hidden')) return A.cerrarModal();
      if (A.ruta === 'insp' && A.insp) return ACT.salirInsp();
      if (A.ruta !== 'inicio' && A.user) return A.go('inicio');
      Native.salirApp();
    });
    vigilarSesion();
    try { if (navigator.getBattery) { const b = await navigator.getBattery(); const f = () => { A.bateria = b.level; banner(); }; b.onlevelchange = f; f(); } } catch (e) { /* sin API */ }
    try { if (navigator.storage && navigator.storage.estimate) { const q = await navigator.storage.estimate(); A.espacioBajo = q.quota && q.quota - q.usage < 500 * 1024 * 1024; } } catch (e) { /* sin API */ }
    if (A.sync) setInterval(() => A.sync(), 5 * 60000);
  }
  window.addEventListener('load', init);
})();
