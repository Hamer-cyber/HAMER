/*
 * CheckCarro Bomberos — interfaz (parte 2): emergencia (P10), capitán (P9), ficha de taller,
 * historial (P11), indicadores (P12), Más, administración (P13), sincronización, PDF y respaldo.
 */
(function () {
  'use strict';
  const L = window.Logic; const A = window.A; const ACT = A.ACT; const esc = A.esc; const now = A.now;
  const $ = (s) => document.querySelector(s);
  const BUILD = window.BUILD || { debug: true };
  const pdfCtx = () => ({ S: A.S, getBlob: DB.getBlobData, nombre: A.nombre, tipos: A.CH.tipos, zonas: A.CH.zonas, pauta: A.pauta, items: A.S.pautas || A.CH.items });
  async function guardarPdf(nombre, dataUri, temporal) {
    const key = `pdf/${nombre}`; await DB.putBlob(key, dataUri, { tipo: 'pdf', temporal: temporal !== false }); return key;
  }
  async function compartirPdf(nombre, dataUri, texto) {
    await guardarPdf(nombre, dataUri);
    try { await Native.compartirArchivo(nombre, dataUri, nombre, texto); } catch (e) { A.toast('No se pudo compartir: ' + (e.message || e)); }
  }
  A.compartirPdf = compartirPdf;

  // ------------------------------------------------------------ P10 Emergencia
  A.vistaEmergencia = function () {
    const i = A.insp; const grupos = {};
    A.items.forEach((it) => { (grupos[it.seccion] = grupos[it.seccion] || []).push(it); });
    const hechos = A.items.filter((x) => i.respuestas[x.id]).length;
    return `${A.cabeceraInsp()}<h1>${i.momento === 'POST' ? 'Post-emergencia' : 'Emergencia'}</h1>
      <div class="sm">${hechos} de ${A.items.length} ítems · ★ = crítico · toca B, R o M</div>
      ${i.momento === 'EMERGENCIA' ? '<button class="btn block sec chico" style="margin:8px 0" data-a="todoB">Marcar los no revisados como B en la sección abierta</button>' : ''}
      ${Object.entries(grupos).map(([sec, its], k) => `<details class="card" ${i.secAbierta === sec || (!i.secAbierta && k === 0) ? 'open' : ''} data-sec="${esc(sec)}">
        <summary>${esc(sec)} <span class="sm" style="margin-left:auto">${its.filter((x) => i.respuestas[x.id]).length}/${its.length}${i.secciones[sec] ? ' · ' + L.fmtHora(i.secciones[sec]) : ''}</span></summary>
        ${its.map((it) => { const r = i.respuestas[it.id] || {}; return `<div class="linea-item"><div class="grow">${it.critico ? '<b>★</b> ' : ''}${esc(it.texto)}${r.observacion ? `<div class="sm">${esc(r.observacion)}</div>` : ''}</div>
          <div class="compacto" role="group" aria-label="${esc(it.texto)}">${['B', 'R', 'M'].map((v) => `<button class="${v.toLowerCase()} ${r.valor === v ? 'on' : ''}" data-a="emVal" data-x="${it.id}|${v}" aria-label="${v === 'B' ? 'Bueno' : v === 'R' ? 'Regular' : 'Malo'}" aria-pressed="${r.valor === v}">${v}</button>`).join('')}</div></div>`; }).join('')}
      </details>`).join('')}
      <button class="btn block ok" style="margin-top:12px" data-a="emFirmar">Cierre y firmas →</button>`;
  };
  A.afterEmergencia = () => {
    document.querySelectorAll('details[data-sec]').forEach((d) => d.addEventListener('toggle', () => { if (d.open) { A.insp.secAbierta = d.dataset.sec; A.guardarInsp(); } }));
  };
  function marcaSeccion(it) { if (!A.insp.secciones[it.seccion]) A.insp.secciones[it.seccion] = now(); A.insp.secAbierta = it.seccion; }
  ACT.emVal = (x) => {
    Native.haptic(); const [id, v] = x.split('|'); const it = A.items.find((k) => k.id === id);
    const prev = A.insp.respuestas[id] || {}; A.insp.respuestas[id] = Object.assign({}, prev, { valor: v, timestamp: now() }); marcaSeccion(it);
    A.guardarInsp();
    if (v === 'M' || v === 'R') A.hojaFoto(it, () => A.render(), () => A.render()); else A.render();
  };
  ACT.todoB = () => {
    const sec = A.insp.secAbierta || A.items[0].seccion;
    A.items.filter((x) => x.seccion === sec && !A.insp.respuestas[x.id]).forEach((x) => { A.insp.respuestas[x.id] = { valor: 'B', timestamp: now() }; marcaSeccion(x); });
    A.guardarInsp(); A.render();
  };
  ACT.emFirmar = () => A.pos('firmas');

  // ------------------------------------------------------------------ P9 Capitán
  ACT.capitan = async (inspId, unidadId) => {
    A.cerrarModal();
    const cap = await A.pedirPin(['CAPITAN', 'ADMIN'], 'PIN del capitán');
    if (!cap) return;
    const insp = A.S.inspecciones.find((i) => i.id === inspId);
    A.insp = null; A.go('capitan', { inspId, unidadId: unidadId || (insp && insp.unidadId), capId: cap.id });
  };
  A.VISTAS.capitan = function () {
    const insp = A.S.inspecciones.find((i) => i.id === A.p.inspId); const u = A.unidad(A.p.unidadId); const e = L.estadoUnidad(A.S, u, now());
    const color = insp ? insp.estadoSemaforo : e.color; const desac = insp ? Object.entries(insp.respuestas).filter(([, r]) => r.desacuerdo) : [];
    const items = A.pauta(u.tipo, insp ? insp.momento : 'RONDA');
    const reemp = A.S.reemplazos.find((r) => r.unidadId === u.id && !r.cerrado);
    return `${A.encabezado('Decisión del capitán')}
      <div class="card franja sem-${color}"><div class="row between"><div class="unidad-num">${A.TIPO_IC[u.tipo]} ${esc(u.numero)}</div>${A.semChip(color)}</div>
        <div>${insp ? `${esc(A.MOMENTO_TXT[insp.momento])} · ${L.fmtFechaHora(insp.horaFin)} · ${esc(A.nombre(insp.inspectorId))} / ${esc(A.nombre(insp.verificadorId))}` : 'Sin inspección vigente'}</div>
        <div class="sm">${esc(e.motivo)}</div></div>
      ${desac.length ? `<div class="card"><h3>Desacuerdos (decide el capitán)</h3>${desac.map(([id, r]) => { const it = items.find((x) => x.id === id) || { texto: id }; return `<div class="linea-item"><div class="grow">${esc(it.texto)}<div class="sm">Lector: ${r.lector || '—'} · Verificador: ${r.verificador || '—'} · Guardado: ${r.valor}${insp.resolucion && insp.resolucion[id] ? ' · Capitán: ' + insp.resolucion[id] : ''}</div></div>
        <div class="compacto">${['B', 'R', 'M'].map((v) => `<button class="${v.toLowerCase()} ${insp.resolucion && insp.resolucion[id] === v ? 'on' : ''}" data-a="resolver" data-x="${id}|${v}">${v}</button>`).join('')}</div></div>`; }).join('')}
        <p class="sm">La decisión queda registrada. El semáforo se mantiene con la calificación más severa.</p></div>` : ''}
      <div class="card"><b>Firma del capitán: ${esc(A.nombre(A.p.capId))}</b><canvas class="firma" id="firmaCap"></canvas><button class="btn chico sec" data-a="borrarFirmaCap">Borrar</button></div>
      <div style="display:grid;gap:10px">
      ${insp && (color === 'VERDE' || color === 'AMARILLO') && e.apto !== false ? `<button class="btn block ok" data-a="decidir" data-x="AUTORIZADA">✓ Autorizar salida</button>` : ''}
      ${color === 'ROJO' || e.apto === false ? `<button class="btn block peligro" data-a="decidir" data-x="RETIRADO">Retirar carro</button>
        ${reemp ? `<div class="card"><b>Reemplazo solicitado</b><div class="cuenta" data-cuenta="${reemp.solicitado + A.S.config.reemplazoMin * 60000}">30:00</div>${reemp.asignado ? `Asignado: ${esc(A.unidad(reemp.asignado).numero)}` : ''}</div>` : `<button class="btn block warn" data-a="decidir" data-x="REEMPLAZO">Solicitar reemplazo (30:00)</button>`}` : ''}
      <label for="motivoF">Motivo para forzar la salida</label><textarea id="motivoF" placeholder="Escribe el motivo (obligatorio para forzar)"></textarea>
      <button class="btn block gris" data-a="decidir" data-x="FORZADA">Forzar salida</button>
      <button class="btn block sec" data-a="tab" data-x="inicio">Volver</button></div>`;
  };
  A.AFTER.capitan = () => { montarFirmaSimple('#firmaCap', (d) => (A._firmaCap = d)); A._firmaCap = null; A.cuentas(); };
  function montarFirmaSimple(sel, cb) {
    const cv = $(sel); if (!cv) return; const dpr = window.devicePixelRatio || 1; const r = cv.getBoundingClientRect();
    cv.width = r.width * dpr; cv.height = r.height * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr); g.lineWidth = 3; g.lineCap = 'round';
    let dib = false; const p = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    cv.onpointerdown = (e) => { dib = true; cv.setPointerCapture(e.pointerId); g.beginPath(); g.moveTo(...p(e)); };
    cv.onpointermove = (e) => { if (dib) { g.lineTo(...p(e)); g.stroke(); } };
    cv.onpointerup = () => { dib = false; cb(cv.toDataURL('image/png')); };
  }
  ACT.borrarFirmaCap = () => { const cv = $('#firmaCap'); cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); A._firmaCap = null; };
  ACT.resolver = (x) => {
    const [id, v] = x.split('|'); const insp = A.S.inspecciones.find((i) => i.id === A.p.inspId);
    insp.resolucion = Object.assign({}, insp.resolucion, { [id]: v }); A.audit('RESOLUCION_DESACUERDO', 'Inspeccion', insp.id, insp.respuestas[id].valor, v); A.guardar(); A.render();
  };
  ACT.decidir = async (d) => {
    if (!A._firmaCap) return A.toast('Firma del capitán pendiente');
    const insp = A.S.inspecciones.find((i) => i.id === A.p.inspId); const u = A.unidad(A.p.unidadId);
    const key = `firmas/cap_${L.uuid()}.png`; await DB.putBlob(key, A._firmaCap, { tipo: 'firma' });
    if (d === 'FORZADA') {
      const motivo = $('#motivoF').value.trim(); if (!motivo) return A.toast('Escribe el motivo para forzar la salida');
      if (!(await A.confirmar(`¿Forzar la salida de la ${u.numero}? Queda registrado con tu firma y el motivo.`, 'Forzar salida', 'Cancelar'))) return;
      if (insp) Object.assign(insp, { salidaForzada: true, motivoSalidaForzada: motivo, decisionCapitan: 'SALIDA FORZADA', decisionPorId: A.p.capId, firmaCapitan: key });
      L.registrarSalida(A.S, u.id, now(), { forzada: true, motivo, capitanId: A.p.capId, inspeccionId: insp && insp.id });
      A.audit('SALIDA_FORZADA', 'Unidad', u.id, null, { motivo, capitan: A.p.capId });
      A.S.alertas.push({ id: L.uuid(), para: 'COMANDANCIA', texto: `Salida forzada de ${u.numero}: ${motivo}`, fecha: now(), leida: false });
    } else if (d === 'AUTORIZADA') {
      Object.assign(insp, { autorizadoPorId: A.p.capId, firmaCapitan: key, decisionCapitan: 'SALIDA AUTORIZADA', horaAutorizacion: now() });
      A.audit('AUTORIZA_SALIDA', 'Inspeccion', insp.id, null, { capitan: A.p.capId });
    } else if (d === 'RETIRADO') {
      if (insp) Object.assign(insp, { decisionCapitan: 'CARRO RETIRADO', decisionPorId: A.p.capId, firmaCapitan: key });
      A.audit('RETIRA_CARRO', 'Unidad', u.id, null, { capitan: A.p.capId });
    } else if (d === 'REEMPLAZO') {
      if (insp) Object.assign(insp, { decisionCapitan: 'CARRO RETIRADO · REEMPLAZO SOLICITADO', decisionPorId: A.p.capId, firmaCapitan: key });
      A.S.reemplazos.push({ id: L.uuid(), unidadId: u.id, solicitado: now(), solicitadoPor: A.p.capId, asignado: null });
      A.S.alertas.push({ id: L.uuid(), para: 'COMANDANCIA', tipo: 'ROJA', texto: `Asignar reemplazo para ${u.numero} en ≤ ${A.S.config.reemplazoMin} min`, fecha: now(), leida: false });
      A.audit('SOLICITA_REEMPLAZO', 'Unidad', u.id);
    }
    if (insp) A.encolarSync('decision', insp.id);
    await A.guardar(); A.tick(); A.toast('Decisión registrada'); A.render();
  };
  ACT.asignarReemplazo = (rid) => {
    const r = A.S.reemplazos.find((x) => x.id === rid);
    const aptas = A.S.unidades.filter((u) => u.activo && !u.baja && u.id !== r.unidadId && L.estadoUnidad(A.S, u, now()).apto !== false);
    A.modal(`<h2>Reemplazo para ${esc(A.unidad(r.unidadId).numero)}</h2>${aptas.map((u) => `<button class="btn block sec" style="margin:6px 0" data-r="${u.id}">${A.TIPO_IC[u.tipo]} ${esc(u.numero)} · ${L.SEMAFORO_TXT[L.estadoUnidad(A.S, u, now()).color].titulo}</button>`).join('') || '<p>No hay carros disponibles en la compañía. Coordina con otra compañía y regístralo aquí:</p>'}
      <label for="rOtro">Otra unidad (texto)</label><input id="rOtro"><button class="btn block" id="rOk" style="margin-top:8px">Asignar</button><button class="btn block gris" style="margin-top:8px" data-a="cerrarModal">Cancelar</button>`);
    const fin = async (val, txt) => { r.asignado = val; r.asignadoTexto = txt || null; r.asignadoEn = now(); r.cerrado = true; A.audit('ASIGNA_REEMPLAZO', 'Unidad', r.unidadId, null, val || txt); await A.guardar(); A.cerrarModal(); A.render(); };
    document.querySelectorAll('#modal [data-r]').forEach((b) => (b.onclick = () => fin(b.dataset.r)));
    $('#rOk').onclick = () => { const t = $('#rOtro').value.trim(); if (!t) return A.toast('Elige o escribe la unidad'); fin(null, t); };
  };

  // ------------------------------------------------------------ Ficha de taller
  ACT.verFicha = (id) => { A.cerrarModal(); A.insp = null; A.go('ficha', { id }); };
  A.VISTAS.ficha = function () {
    const f = A.S.fichas.find((x) => x.id === A.p.id); const u = A.unidad(f.unidadId); const insp = A.S.inspecciones.find((x) => x.id === f.inspeccionId) || {};
    const rei = L.reiteraciones(A.S, u.id, now()); const puede = ['TALLER', 'ADMIN', 'COMANDANCIA'].includes(A.user.rol);
    const sig = { PENDIENTE: 'EN_TALLER', EN_TALLER: 'REPARADO' }[f.estado];
    setTimeout(async () => { for (const h of f.hallazgos) if (h.fotoKey) { const d = await DB.getBlobData(h.fotoKey); const el = document.getElementById('fh_' + h.itemId); if (el && d) el.src = d; } }, 0);
    const pasos = ['PENDIENTE', 'EN_TALLER', 'REPARADO', 'LIBERADO'];
    return `${A.encabezado('Ficha de taller')}
      <div class="card franja sem-${f.criticidad}"><div class="row between"><div class="unidad-num">${A.TIPO_IC[u.tipo]} ${esc(u.numero)}</div>${A.semChip(f.criticidad)}</div>
        <div>${esc(u.patente)} · ${esc(A.CH.tipos[u.tipo])} · ${esc(u.compania)}ª Cía.</div><div class="sm">Ingreso ${L.fmtFechaHora(f.fechaIngreso)} · Inspector ${esc(A.nombre(insp.inspectorId))} · Verificador ${esc(A.nombre(insp.verificadorId))} · Km ${esc(insp.kmSalida || '—')}</div></div>
      <div class="card"><b>Estado</b><div class="row wrap" style="margin-top:6px">${pasos.map((p) => `<span class="badge ${p === f.estado ? 'rojo' : ''}">${p.replace('_', ' ')}</span>`).join('→')}</div>
        ${f.estado === 'REPARADO' ? '<p class="sm">Se libera solo después de una reinspección reforzada sin rojo.</p>' : ''}
        ${f.estado === 'PENDIENTE' && now() - f.fechaIngreso > A.S.config.fichaDiagHoras * 3600000 ? '<p class="badge rojo">Más de 24 h sin diagnóstico</p>' : ''}
        ${puede && sig ? `<button class="btn block" style="margin-top:8px" data-a="fichaEstado" data-x="${sig}">Pasar a ${sig.replace('_', ' ')}</button>` : ''}
        ${puede ? `<label for="diag">Diagnóstico del mecánico</label><textarea id="diag">${esc(f.diagnostico || '')}</textarea>
          <label>¿El semáforo coincidió con el diagnóstico del mecánico?</label><div class="grid2"><button class="btn ${f.concordancia === true ? 'ok' : 'sec'}" data-a="concord" data-x="1">Sí coincide</button><button class="btn ${f.concordancia === false ? 'peligro' : 'sec'}" data-a="concord" data-x="0">No coincide</button></div>
          <button class="btn block sec" style="margin-top:8px" data-a="guardarDiag">Guardar diagnóstico</button>` : ''}</div>
      <h2>Hallazgos</h2>${f.hallazgos.map((h) => `<div class="card ${rei.en30.some((r) => r.itemId === h.itemId) ? 'reit' : ''}"><div class="row"><img class="mini" style="width:96px;height:72px" id="fh_${h.itemId}" alt="Foto" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">
        <div class="grow"><b>${h.critico ? '★ ' : ''}${esc(h.texto)}</b><div class="sm">${esc(h.zona || '')} · ${h.valor === 'M' ? 'Malo' : 'Regular'}${h.critico ? ' · crítico' : ''}</div>${h.observacion ? `<div>${esc(h.observacion)}</div>` : ''}</div></div></div>`).join('')}
      <h2>Reiteraciones (30 días)</h2><div class="card">${rei.en30.length ? rei.en30.map((r) => { const it = (A.S.pautas || A.CH.items).find((x) => x.id === r.itemId); return `<div>${esc(it ? it.texto : r.itemId)}: <b>${r.n} veces</b>${rei.consecutivas.includes(r.itemId) ? ' · crítico dos veces seguidas' : ''}</div>`; }).join('') : 'Sin reiteraciones.'}</div>
      <div class="card"><b>Capitán:</b> ${esc(insp.decisionCapitan || 'Pendiente')}</div>
      <button class="btn block peligro" data-a="pdfFicha" data-x="${f.id}">📄 Compartir ficha en PDF</button>
      <p class="sm">Sirve de respaldo para iniciar las 3 cotizaciones que exige la Ley de Transparencia. Sin señal: compártela por Bluetooth desde el menú de compartir o muéstrala en pantalla.</p>`;
  };
  ACT.fichaEstado = async (nuevo) => {
    const f = A.S.fichas.find((x) => x.id === A.p.id); const antes = f.estado;
    L.cambiarEstadoFicha(A.S, f, nuevo, now()); A.audit('FICHA_ESTADO', 'FichaTaller', f.id, antes, nuevo); A.encolarSync('ficha', f.id);
    if (nuevo === 'REPARADO') A.S.alertas.push({ id: L.uuid(), para: 'CAPITAN', texto: `${A.unidad(f.unidadId).numero} reparado: requiere reinspección reforzada para volver a quedar apto`, fecha: now(), leida: false });
    await A.guardar(); A.render();
  };
  ACT.guardarDiag = async () => { const f = A.S.fichas.find((x) => x.id === A.p.id); f.diagnostico = $('#diag').value; if (!f.fechaDiagnostico) f.fechaDiagnostico = now(); A.audit('DIAGNOSTICO', 'FichaTaller', f.id); await A.guardar(); A.toast('Diagnóstico guardado'); A.render(); };
  ACT.concord = async (v) => { const f = A.S.fichas.find((x) => x.id === A.p.id); f.concordancia = v === '1'; await A.guardar(); A.render(); };
  ACT.pdfFicha = async (id) => {
    A.toast('Generando PDF…'); const f = A.S.fichas.find((x) => x.id === id); const u = A.unidad(f.unidadId);
    const d = await PDFS.fichaTaller(pdfCtx(), f); await compartirPdf(`ficha_${u.numero}_${L.fechaId(f.fechaIngreso)}.pdf`, d, `Ficha de taller ${u.numero}`);
  };
  ACT.pdfInsp = async (id) => {
    A.toast('Generando PDF…'); const i = A.S.inspecciones.find((x) => x.id === id); const u = A.unidad(i.unidadId);
    const d = await PDFS.inspeccion(pdfCtx(), i, A.pauta(u.tipo, i.momento)); await compartirPdf(`inspeccion_${u.numero}_${L.fechaId(i.horaInicio || i.fecha)}_${i.momento}.pdf`, d);
  };

  // ---------------------------------------------------------------- P11 Historial
  A.VISTAS.historial = function () {
    const p = A.p; const S = A.S; const desde = p.desde || L.addDays(L.fechaId(now()), -30); const hasta = p.hasta || L.fechaId(now());
    const lista = S.inspecciones.filter((i) => (!p.unidadId || i.unidadId === p.unidadId) && (!p.estado || i.estadoSemaforo === p.estado || (p.estado === 'NO_REALIZADA' && i.estado === 'NO_REALIZADA')))
      .filter((i) => { const d = L.fechaId(i.horaInicio || i.fecha); return d >= desde && d <= hasta; }).sort((a, b) => (b.horaInicio || b.fecha) - (a.horaInicio || a.fecha)).slice(0, 150);
    const reps = (S.reportesGen || []).slice(-6).reverse();
    return `${A.encabezado('Historial')}
      <div class="card"><div class="grid2"><div><label for="hU">Carro</label><select id="hU"><option value="">Todos</option>${S.unidades.map((u) => `<option value="${u.id}" ${p.unidadId === u.id ? 'selected' : ''}>${esc(u.numero)}${u.baja ? ' (baja)' : ''}</option>`).join('')}</select></div>
        <div><label for="hE">Estado</label><select id="hE"><option value="">Todos</option>${['VERDE', 'AMARILLO', 'ROJO'].map((k) => `<option value="${k}" ${p.estado === k ? 'selected' : ''}>${L.SEMAFORO_TXT[k].titulo}</option>`).join('')}<option value="NO_REALIZADA" ${p.estado === 'NO_REALIZADA' ? 'selected' : ''}>No realizada</option></select></div>
        <div><label for="hD">Desde</label><input type="date" id="hD" value="${desde}"></div><div><label for="hH">Hasta</label><input type="date" id="hH" value="${hasta}"></div></div>
        <button class="btn block chico" style="margin-top:8px" data-a="filtrarHist">Filtrar</button></div>
      ${reps.length ? `<h2>Reportes</h2>${reps.map((r) => `<button class="btn block sec chico" style="margin:4px 0" data-a="abrirReporte" data-x="${r.id}">📄 ${esc(r.titulo)}</button>`).join('')}` : ''}
      <h2>Línea de tiempo</h2><div class="timeline">${lista.length ? lista.map((i) => itemHist(i)).join('') : '<p class="vacio">Sin registros en este período. Escanea el QR del carro para empezar.</p>'}</div>`;
  };
  function itemHist(i) {
    const u = A.unidad(i.unidadId); const rei = u ? L.reiteraciones(A.S, u.id, now()) : { en30: [] };
    if (i.estado === 'NO_REALIZADA') return `<div class="card franja sem-GRIS"><b>${esc(u.numero)}</b> · Ronda no realizada · turno ${esc(i.turnoId)}</div>`;
    const hall = Object.entries(i.respuestas || {}).filter(([, r]) => r.valor && r.valor !== 'B');
    const reit = hall.some(([id]) => rei.en30.some((r) => r.itemId === id));
    return `<div class="card franja sem-${i.estadoSemaforo || 'GRIS'} ${reit ? 'reit' : ''}" role="button" tabindex="0" data-a="detalleInsp" data-x="${i.id}">
      <div class="row between"><b>${A.TIPO_IC[u.tipo]} ${esc(u.numero)} · ${esc(A.MOMENTO_TXT[i.momento])}</b>${i.estado === 'CERRADA' ? A.semChip(i.estadoSemaforo) : `<span class="badge">${esc(i.estado.replace('_', ' '))}</span>`}</div>
      <div class="sm">${L.fmtFechaHora(i.horaInicio || i.fecha)} · ${esc(A.nombre(i.inspectorId))} / ${esc(A.nombre(i.verificadorId))}</div>
      <div>${hall.length} hallazgo(s)${reit ? ' · <b>reiteración</b>' : ''}${i.transcritaDeCartilla ? ' · <span class="badge">transcrita</span>' : ''}${i.horaInconsistente ? ' · <span class="badge amar">hora inconsistente</span>' : ''}${i.salidaForzada ? ' · <span class="badge rojo">salida forzada</span>' : ''}${Object.values(i.respuestas || {}).some((r) => r.desacuerdo) ? ' · <span class="badge amar">desacuerdo</span>' : ''}</div></div>`;
  }
  ACT.filtrarHist = () => A.go('historial', { unidadId: $('#hU').value || null, estado: $('#hE').value || null, desde: $('#hD').value, hasta: $('#hH').value });
  ACT.detalleInsp = (id) => {
    const i = A.S.inspecciones.find((x) => x.id === id); const u = A.unidad(i.unidadId); const items = A.pauta(u.tipo, i.momento);
    if (i.estado === 'EN_CURSO' || i.estado === 'INTERRUMPIDA') { A.cerrarModal(); return A.abrirInspeccion(i); }
    const notas = A.S.notasCorreccion.filter((n) => n.inspeccionId === id);
    A.modal(`<div class="row between"><h2>${esc(u.numero)} · ${esc(A.MOMENTO_TXT[i.momento])}</h2>${A.semChip(i.estadoSemaforo)}</div>
      <p class="sm">${L.fmtFechaHora(i.horaInicio)} → ${i.horaFin ? L.fmtHora(i.horaFin) : '—'} · Solo lectura</p>
      ${items.map((it) => { const r = i.respuestas[it.id] || {}; return `<div class="linea-item"><div class="grow">${it.critico ? '★ ' : ''}${esc(it.texto)}${r.observacion ? `<div class="sm">${esc(r.observacion)}</div>` : ''}${r.fotoKey ? `<img class="mini" data-foto="${esc(r.fotoKey)}" alt="Foto">` : ''}</div><b>${r.valor || '—'}${r.desacuerdo ? ' ⚠' : ''}</b></div>`; }).join('')}
      ${i.decisionCapitan ? `<p><b>Capitán:</b> ${esc(i.decisionCapitan)} ${i.motivoSalidaForzada ? '· ' + esc(i.motivoSalidaForzada) : ''}</p>` : ''}
      ${notas.length ? `<h3>Notas de corrección</h3>${notas.map((n) => `<div class="card">${L.fmtFechaHora(n.fecha)} · ${esc(A.nombre(n.capitanId))}: <b>${esc(n.que)}</b> — ${esc(n.porque)}</div>`).join('')}` : ''}
      <div style="display:grid;gap:8px;margin-top:10px"><button class="btn block sec" data-a="pdfInsp" data-x="${i.id}">📄 PDF</button>
      <button class="btn block sec" data-a="notaCorreccion" data-x="${i.id}">Agregar nota de corrección</button><button class="btn block gris" data-a="cerrarModal">Cerrar</button></div>`);
    document.querySelectorAll('#modal [data-foto]').forEach(async (im) => { const d = await DB.getBlobData(im.dataset.foto); if (d) { im.src = d; im.onclick = () => A.modal(`<img class="zoom" src="${d}"><button class="btn block" data-a="cerrarModal">Cerrar</button>`); } });
  };
  ACT.notaCorreccion = async (id) => {
    const cap = await A.pedirPin(['CAPITAN', 'ADMIN'], 'PIN del capitán para la nota de corrección'); if (!cap) return;
    A.modal(`<h2>Nota de corrección</h2><p class="sm">La inspección cerrada no se modifica: la nota queda vinculada.</p><label for="nQue">Qué cambió</label><textarea id="nQue"></textarea><label for="nPq">Por qué</label><textarea id="nPq"></textarea>
      <div class="grid2" style="margin-top:10px"><button class="btn sec" data-a="cerrarModal">Cancelar</button><button class="btn" id="nOk">Guardar</button></div>`);
    $('#nOk').onclick = async () => {
      const n = { id: L.uuid(), inspeccionId: id, capitanId: cap.id, fecha: now(), que: $('#nQue').value.trim(), porque: $('#nPq').value.trim() };
      if (!n.que || !n.porque) return A.toast('Completa qué cambió y por qué');
      A.S.notasCorreccion.push(n); A.audit('NOTA_CORRECCION', 'Inspeccion', id, null, n); A.encolarSync('nota', n.id); await A.guardar(); A.cerrarModal(); A.toast('Nota guardada');
    };
  };
  ACT.abrirReporte = async (id) => {
    const r = A.S.reportesGen.find((x) => x.id === id); const d = await DB.getBlobData(r.key);
    if (!d) return A.toast('El archivo ya no está en el teléfono'); Native.compartirArchivo(r.archivo, d, r.titulo);
  };
  A.reporteAuto = async (tipo, e) => {
    try {
      const titulo = tipo === 'MENSUAL' ? `Reporte mensual ${e.mes}` : `Consolidado semanal ${e.desde} a ${e.hasta}`;
      const filtro = tipo === 'MENSUAL' ? { mes: e.mes } : { desde: e.desde, hasta: e.hasta };
      const d = await PDFS.reporte(pdfCtx(), titulo, filtro); const archivo = `${tipo === 'MENSUAL' ? 'reporte_mensual_' + e.mes : 'semanal_' + e.hasta}.pdf`;
      const key = `pdf/${archivo}`; await DB.putBlob(key, d, { tipo: 'pdf', temporal: false });
      A.S.reportesGen.push({ id: L.uuid(), tipo, titulo, key, archivo, fecha: now() });
      A.S.alertas.push({ id: L.uuid(), para: 'COMANDANCIA', texto: `${titulo} listo en Historial`, fecha: now(), leida: false });
      await A.guardar();
    } catch (err) { console.error(err); }
  };

  // ------------------------------------------------------------- P12 Indicadores
  A.VISTAS.indicadores = function () {
    const S = A.S; const mes = A.p.mes || L.fechaId(now()).slice(0, 7); const uid = A.p.unidadId || null;
    const [y, m] = mes.split('-').map(Number); const mesAnt = `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, '0')}`;
    const k = L.indicadores(S, { mes, unidadId: uid }); const ka = L.indicadores(S, { mes: mesAnt, unidadId: uid });
    const lb = S.meta.lineaBase;
    const meses = []; for (let i = 0; i < 12; i++) { const d = new Date(Date.UTC(y, m - 1 - i, 1)); meses.push(d.toISOString().slice(0, 7)); }
    const tarjeta = (t, v, va, meta, unidad, mejorArriba) => {
      let fl = ''; if (v != null && va != null && v !== va) { const sube = v > va; fl = `<span class="${sube === mejorArriba ? 'flecha-up' : 'flecha-down'}">${sube ? '▲' : '▼'}</span>`; }
      return `<div class="card"><div class="sm">${t}</div><div class="kpi">${v == null ? 's/d' : String(v).replace('.', ',') + (unidad || '')} ${fl}</div><div class="sm">${meta}${va != null ? ` · mes anterior: ${String(va).replace('.', ',')}${unidad || ''}` : ''}</div></div>`;
    };
    // barras semanales de cumplimiento
    const semanas = []; let d0 = `${mes}-01`; while (L.weekday(d0) !== 1) d0 = L.addDays(d0, -1);
    for (let s = 0; s < 6; s++) { const ini = L.addDays(d0, s * 7), fin = L.addDays(ini, 6); if (ini.slice(0, 7) > mes) break; const ks = L.indicadores(S, { desde: ini, hasta: fin, unidadId: uid }); semanas.push({ ini, v: ks.cumplimiento, an: ks.anomalias }); }
    const W = 320, H = 150, bw = W / Math.max(semanas.length, 1);
    const barras = `<svg viewBox="0 0 ${W} ${H + 30}" role="img" aria-label="Cumplimiento semanal" style="width:100%;max-width:560px">
      <line x1="0" x2="${W}" y1="${H - H * 0.9}" y2="${H - H * 0.9}" stroke="var(--verde)" stroke-dasharray="4 3"/><text x="${W - 2}" y="${H - H * 0.9 - 3}" font-size="9" text-anchor="end" fill="var(--verde)">meta 90 %</text>
      ${semanas.map((s, i) => `<rect x="${i * bw + 8}" y="${H - (s.v || 0) / 100 * H}" width="${bw - 16}" height="${(s.v || 0) / 100 * H}" fill="${s.v == null ? 'var(--borde)' : s.v >= 90 ? 'var(--verde)' : 'var(--amarillo)'}"/>
      <text x="${i * bw + bw / 2}" y="${H + 12}" font-size="9" text-anchor="middle" fill="var(--txt2)">${s.ini.slice(8)}/${s.ini.slice(5, 7)}</text><text x="${i * bw + bw / 2}" y="${H + 24}" font-size="9" text-anchor="middle" fill="var(--txt)">${s.v == null ? 's/d' : Math.round(s.v) + '%'}</text>`).join('')}</svg>`;
    return `${A.encabezado('Indicadores')}
      <div class="grid2"><div><label for="iM">Mes</label><select id="iM">${meses.map((x) => `<option ${x === mes ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div><label for="iU">Carro</label><select id="iU"><option value="">Toda la compañía</option>${S.unidades.map((u) => `<option value="${u.id}" ${uid === u.id ? 'selected' : ''}>${esc(u.numero)}</option>`).join('')}</select></div></div>
      <button class="btn block chico" style="margin-top:8px" data-a="filtrarInd">Ver</button>
      <div class="card">${lb ? `Línea base fijada el ${L.fmtFecha(lb.fijadaEn)} (cumplimiento ${lb.cumplimiento == null ? 's/d' : lb.cumplimiento + ' %'}, anomalías ${lb.anomalias}).` : '<b>Sin línea base</b>: se mide en las primeras 4 semanas del piloto.'}</div>
      <div class="grid2">
        ${tarjeta('Cumplimiento de inspecciones', k.cumplimiento, ka.cumplimiento, 'Meta ≥ 90 %', ' %', true)}
        ${tarjeta('Checklists completos', k.completos, ka.completos, 'Meta ≥ 95 %', ' %', true)}
        ${tarjeta('Tiempo de ronda', k.tiempoRonda, ka.tiempoRonda, 'Meta ≤ 5 min', ' min', false)}
        ${tarjeta('Anomalías detectadas antes del despacho', k.anomalias, ka.anomalias, 'Seguimiento', '', true)}
        ${tarjeta('Fallas durante emergencias', k.fallasEmergencia, ka.fallasEmergencia, 'Meta: bajar vs línea base', '', false)}
        ${tarjeta('Concordancia del semáforo', k.concordancia, ka.concordancia, `Meta ≥ 80 % · ${k.revisadas} revisadas`, ' %', true)}</div>
      <h2>Cumplimiento semanal</h2><div class="card">${barras}</div>
      <h2>Reiteraciones por carro (30 días)</h2><div class="card"><table class="tabla"><tr><th>Carro</th><th>Ítems</th><th>★ seguidas</th></tr>
        ${S.unidades.filter((u) => !u.baja).map((u) => { const r = L.reiteraciones(S, u.id, now()); return `<tr><td>${esc(u.numero)}</td><td>${r.en30.length}</td><td>${r.consecutivas.length}</td></tr>`; }).join('')}</table></div>
      ${['COMANDANCIA', 'ADMIN'].includes(A.user.rol) ? '<button class="btn block sec" data-a="fallaManual">Registrar falla mecánica durante emergencia</button>' : ''}
      <button class="btn block sec" style="margin-top:10px" data-a="pdfReporteMes" data-x="${mes}">📄 Reporte del mes en PDF</button>`;
  };
  ACT.filtrarInd = () => A.go('indicadores', { mes: $('#iM').value, unidadId: $('#iU').value || null });
  ACT.pdfReporteMes = async (mes) => { A.toast('Generando PDF…'); const d = await PDFS.reporte(pdfCtx(), `Reporte mensual ${mes}`, { mes }); compartirPdf(`reporte_${mes}.pdf`, d); };
  ACT.fallaManual = () => {
    A.modal(`<h2>Falla mecánica en servicio</h2><label for="fmU">Carro</label><select id="fmU">${A.S.unidades.map((u) => `<option value="${u.id}">${esc(u.numero)}</option>`).join('')}</select>
      <label for="fmF">Fecha</label><input type="date" id="fmF" value="${L.fechaId(now())}"><label for="fmD">Descripción</label><textarea id="fmD"></textarea>
      <div class="grid2" style="margin-top:10px"><button class="btn sec" data-a="cerrarModal">Cancelar</button><button class="btn" id="fmOk">Guardar</button></div>`);
    $('#fmOk').onclick = async () => { A.S.fallasManual.push({ id: L.uuid(), unidadId: $('#fmU').value, diaId: $('#fmF').value, descripcion: $('#fmD').value, porId: A.user.id }); A.audit('FALLA_MANUAL', 'Unidad', $('#fmU').value); await A.guardar(); A.cerrarModal(); A.render(); };
  };

  // --------------------------------------------------------------------- Más
  A.VISTAS.mas = function () {
    const rol = A.user.rol; const per = L.getRacha(A.S, 'PERSONAL', A.user.id);
    const b = (a, t, x) => `<button class="btn block sec" style="margin:6px 0;justify-content:flex-start" data-a="${a}" ${x ? `data-x="${x}"` : ''}>${t}</button>`;
    const tareas = A.S.tareas.filter((t) => t.estado === 'ABIERTA').length;
    return `${A.encabezado('Más')}
      <div class="card"><b>Mi racha (privada)</b><div class="row between"><span>Turnos seguidos como inspector del día con la ronda completa</span><span class="kpi">${per.actual}</span></div><div class="sm">Récord: ${per.record}. Solo tú ves este dato.</div></div>
      ${b('irFichas', '🔧 Fichas de taller')}
      ${b('irTareas', `📋 Tareas de seguimiento (${tareas})`)}
      ${b('transcribir', '📝 Transcribir cartilla en papel')}
      ${b('elegirCarro', '🔎 Elegir carro sin QR')}
      ${['CAPITAN', 'ADMIN'].includes(rol) ? b('pausa', '⏸ Registrar pausa / feriado del día') : ''}
      ${['CAPITAN', 'ADMIN'].includes(rol) && A.S.meta.horaInconsistente ? b('confirmarHora', '⏱ Confirmar la hora del teléfono') : ''}
      ${['COMANDANCIA', 'ADMIN'].includes(rol) ? b('fallaManual', '⚠ Registrar falla durante emergencia') : ''}
      ${b('cartillaPdf', '🖨 Cartilla plastificada en PDF')}
      ${b('modoOscuro', '🌓 Cambiar modo claro / oscuro')}
      ${rol === 'ADMIN' ? b('irAdmin', '⚙ Administración') : ''}
      <button class="btn block peligro" style="margin-top:14px" data-a="logout">Cerrar sesión</button>
      <p class="sm" style="text-align:center">CheckCarro Bomberos ${esc(BUILD.version)} · Base técnica NFPA 1910 (2024)<br>Proyecto R1 · Grupo 2 · INACAP · Cuerpo de Bomberos de Puente Alto</p>`;
  };
  ACT.irFichas = () => A.go('fichas', { tab: 'mas' });
  ACT.irTareas = () => A.go('tareas', { tab: 'mas' });
  ACT.irAdmin = () => A.go('admin', { tab: 'mas', sec: 'carros' });
  ACT.modoOscuro = () => {
    const r = document.documentElement; const osc = r.classList.contains('oscuro') || (!r.classList.contains('claro') && matchMedia('(prefers-color-scheme: dark)').matches);
    r.classList.toggle('oscuro', !osc); r.classList.toggle('claro', osc); try { localStorage.setItem('tema', osc ? 'claro' : 'oscuro'); } catch (e) { /* ignore */ }
  };
  try { const t = localStorage.getItem('tema'); if (t) document.documentElement.classList.add(t); } catch (e) { /* ignore */ }
  A.VISTAS.fichas = function () {
    const l = A.S.fichas.slice().sort((a, b) => b.fechaIngreso - a.fechaIngreso);
    return `${A.encabezado('Fichas de taller')}${l.length ? l.map((f) => `<div class="card franja sem-${f.estado === 'LIBERADO' ? 'VERDE' : f.criticidad}" role="button" tabindex="0" data-a="verFicha" data-x="${f.id}">
      <div class="row between"><b>${esc(A.unidad(f.unidadId).numero)}</b><span class="badge">${esc(f.estado.replace('_', ' '))}</span></div><div class="sm">${L.fmtFechaHora(f.fechaIngreso)} · ${f.hallazgos.length} hallazgo(s)</div></div>`).join('') : '<p class="vacio">No hay fichas de taller.</p>'}`;
  };
  A.VISTAS.tareas = function () {
    const items = A.S.pautas || A.CH.items;
    const l = A.S.tareas.slice().sort((a, b) => (a.estado === 'ABIERTA' ? -1 : 1) - (b.estado === 'ABIERTA' ? -1 : 1) || b.fecha - a.fecha);
    return `${A.encabezado('Tareas de seguimiento')}${l.length ? l.map((t) => { const it = items.find((x) => x.id === t.itemId); return `<div class="card ${t.estado === 'ABIERTA' ? 'franja sem-AMARILLO' : ''}">
      <div class="row between"><b>${esc(A.unidad(t.unidadId).numero)} · ${esc(it ? it.texto : t.itemId)}</b>${t.prioridadAlta ? '<span class="badge amar">Prioridad alta</span>' : ''}</div>
      <div class="sm">${L.fmtFechaHora(t.fecha)} · ${t.estado === 'ABIERTA' ? 'Abierta' : 'Cerrada ' + L.fmtFecha(t.cerrada)}</div>
      ${t.estado === 'ABIERTA' && ['TALLER', 'CAPITAN', 'ADMIN', 'COMANDANCIA'].includes(A.user.rol) ? `<button class="btn chico" data-a="cerrarTarea" data-x="${t.id}">Marcar resuelta</button>` : ''}</div>`; }).join('') : '<p class="vacio">No hay tareas de seguimiento.</p>'}`;
  };
  ACT.cerrarTarea = async (id) => { const t = A.S.tareas.find((x) => x.id === id); t.estado = 'CERRADA'; t.cerrada = now(); t.porId = A.user.id; A.audit('TAREA_CERRADA', 'TareaSeguimiento', id); await A.guardar(); A.render(); };
  ACT.pausa = async () => {
    const cap = await A.pedirPin(['CAPITAN', 'ADMIN'], 'PIN del capitán'); if (!cap) return;
    const hoy = L.diaOperativoId(now(), A.S.config);
    A.modal(`<h2>Pausa de rachas</h2><p class="sm">El día en pausa no suma ni corta las rachas (feriado, fuera de servicio programado, teléfono sin batería, etc.).</p>
      <label for="paD">Día operativo</label><input type="date" id="paD" value="${hoy}"><label for="paM">Motivo</label><textarea id="paM"></textarea>
      <canvas class="firma" id="firmaPa"></canvas><div class="grid2" style="margin-top:10px"><button class="btn sec" data-a="cerrarModal">Cancelar</button><button class="btn" id="paOk">Guardar</button></div>`);
    let firma = null; montarFirmaSimple('#firmaPa', (d) => (firma = d));
    $('#paOk').onclick = async () => {
      const dia = $('#paD').value, mot = $('#paM').value.trim();
      if (!mot || !firma) return A.toast('Escribe el motivo y firma');
      if (A.S.dias[dia] && A.S.dias[dia].estado === 'CERRADO') return A.toast('Ese día ya se cerró. La pausa solo aplica a días abiertos o futuros.');
      const k = `firmas/pausa_${dia}.png`; await DB.putBlob(k, firma, { tipo: 'firma' });
      A.S.pausas[dia] = { motivo: mot, porId: cap.id, firma: k, fecha: now() }; A.audit('PAUSA', 'DiaOperativo', dia, null, mot); await A.guardar(); A.cerrarModal(); A.toast('Pausa registrada');
    };
  };
  ACT.confirmarHora = async () => {
    const cap = await A.pedirPin(['CAPITAN', 'ADMIN'], 'PIN del capitán');
    if (!cap) return;
    if (!(await A.confirmar(`¿La hora del teléfono es correcta? Ahora marca ${L.fmtFechaHora(now())}.`, 'Sí, es correcta', 'No'))) return A.toast('Corrige la hora del teléfono en Ajustes y vuelve a intentarlo');
    L.confirmarHora(A.S, now()); A.audit('CONFIRMA_HORA', 'Sistema', null, null, now()); await A.guardar(); A.render();
  };
  ACT.cartillaPdf = async () => { A.toast('Generando cartilla…'); const d = await PDFS.cartilla(pdfCtx(), Object.keys(A.CH.tipos)); compartirPdf('cartilla_plastificada.pdf', d); };
  ACT.transcribir = () => {
    const us = A.S.unidades.filter((u) => u.activo && !u.baja);
    A.modal(`<h2>Transcribir cartilla</h2><p class="sm">Para rondas hechas en papel cuando falló el teléfono. Cuenta para la racha si se transcribe dentro de 24 h.</p>
      <label for="tcU">Carro</label><select id="tcU">${us.map((u) => `<option value="${u.id}">${esc(u.numero)} · ${esc(u.patente)}</option>`).join('')}</select>
      <label for="tcF">Fecha y hora de la ronda en papel</label><input type="datetime-local" id="tcF" value="${L.fechaId(now())}T${L.fmtHora(now())}">
      <div class="grid2" style="margin-top:10px"><button class="btn sec" data-a="cerrarModal">Cancelar</button><button class="btn" id="tcOk">Transcribir</button></div>`);
    $('#tcOk').onclick = () => {
      const [f, h] = $('#tcF').value.split('T'); const [y, m, d] = f.split('-').map(Number); const [hh, mm] = h.split(':').map(Number);
      const t = L.zonedToUtc(y, m, d, hh, mm);
      if (now() - t > 24 * 3600000 || t > now()) return A.toast('Solo se pueden transcribir rondas de las últimas 24 h');
      const u = A.unidad($('#tcU').value); A.cerrarModal();
      let turnoId = L.turnoAt(t, A.S.config).id; if (!A.S.turnos[turnoId]) turnoId = L.turnoAt(now(), A.S.config).id;
      A.nuevaInspeccion(u, u.requiereReforzada ? 'REFORZADA' : 'RONDA', { transcritaDeCartilla: true, horaInicio: t, fecha: t, turnoId });
    };
  };

  // ----------------------------------------------------------- P13 Administración
  A.VISTAS.admin = function () {
    if (A.user.rol !== 'ADMIN') return '<p>Solo el administrador.</p>';
    const sec = A.p.sec || 'carros';
    const tabs = [['carros', 'Carros'], ['usuarios', 'Usuarios'], ['items', 'Ítems'], ['config', 'Umbrales y horarios'], ['qr', 'QR y cartilla'], ['respaldo', 'Respaldo'], ['sync', 'Sincronización'], ['auditoria', 'Auditoría']];
    return `${A.encabezado('Administración')}<div class="row wrap">${tabs.map(([k, t]) => `<button class="btn chico ${k === sec ? '' : 'sec'}" data-a="adminSec" data-x="${k}">${t}</button>`).join('')}</div>${ADMIN[sec]()}`;
  };
  ACT.adminSec = (k) => A.go('admin', { tab: 'mas', sec: k });
  const ADMIN = {};
  ADMIN.carros = () => `<h2>Carros</h2>${A.S.unidades.map((u) => `<div class="card"><div class="row between"><b>${A.TIPO_IC[u.tipo]} ${esc(u.numero)} · ${esc(u.patente)}</b>${u.baja ? '<span class="badge">De baja</span>' : u.fueraServicio ? '<span class="badge">Fuera de servicio</span>' : ''}</div>
      <div class="sm">${esc(A.CH.tipos[u.tipo])} · ${esc(u.compania)}ª · días detenido ${u.diasDetenido || 0} · km ${u.ultimoKm || 0}</div>
      <div class="sm" style="word-break:break-all">QR: ${esc(u.codigoQR)}</div>
      <div class="row wrap"><button class="btn chico sec" data-a="editCarro" data-x="${u.id}">Editar</button>${!u.baja ? `<button class="btn chico sec" data-a="fueraServ" data-x="${u.id}">${u.fueraServicio ? 'Volver a servicio' : 'Fuera de servicio'}</button><button class="btn chico peligro" data-a="bajaCarro" data-x="${u.id}">Dar de baja</button>` : ''}</div></div>`).join('')}
    <button class="btn block" data-a="editCarro">+ Agregar carro</button>`;
  ACT.editCarro = (id) => {
    const u = id ? A.unidad(id) : { compania: A.S.config.compania, numero: '', patente: '', tipo: 'CAMION_BOMBA' };
    A.modal(`<h2>${id ? 'Editar' : 'Nuevo'} carro</h2><label for="cN">N.º de unidad</label><input id="cN" value="${esc(u.numero)}" placeholder="B-4">
      <label for="cP">Patente</label><input id="cP" value="${esc(u.patente)}" autocapitalize="characters"><label for="cC">Compañía</label><input id="cC" inputmode="numeric" value="${esc(u.compania)}">
      <label for="cT">Tipo</label><select id="cT">${Object.entries(A.CH.tipos).map(([k, t]) => `<option value="${k}" ${u.tipo === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <div class="grid2" style="margin-top:10px"><button class="btn sec" data-a="cerrarModal">Cancelar</button><button class="btn" id="cOk">Guardar</button></div>`);
    $('#cOk').onclick = async () => {
      const d = { numero: $('#cN').value.trim(), patente: $('#cP').value.trim().toUpperCase(), compania: $('#cC').value.trim(), tipo: $('#cT').value };
      if (!d.numero || !d.patente) return A.toast('Completa el número y la patente');
      d.codigoQR = JSON.stringify({ v: 1, cia: d.compania, unidad: d.numero, patente: d.patente, tipo: d.tipo });
      if (id) { A.audit('EDITA_CARRO', 'Unidad', id, { numero: u.numero, patente: u.patente, tipo: u.tipo }, d); Object.assign(u, d); }
      else { const n = Object.assign({ id: L.uuid(), activo: true, diasDetenido: 0, ultimoKm: 0, ultimaInspeccion: null }, d); A.S.unidades.push(n); A.audit('CREA_CARRO', 'Unidad', n.id, null, d); }
      await A.guardar(); A.cerrarModal(); A.render();
    };
  };
  ACT.fueraServ = async (id) => { const u = A.unidad(id); u.fueraServicio = !u.fueraServicio; A.audit('FUERA_SERVICIO', 'Unidad', id, !u.fueraServicio, u.fueraServicio); await A.guardar(); A.render(); };
  ACT.bajaCarro = async (id) => {
    const u = A.unidad(id); if (!(await A.confirmar(`¿Dar de baja la ${u.numero}? Se archiva con todo su historial y sale de los cálculos desde mañana.`, 'Dar de baja', 'Cancelar'))) return;
    u.bajaDesde = L.addDays(L.diaOperativoId(now(), A.S.config), 1); u.baja = true; u.activo = false; A.audit('BAJA_CARRO', 'Unidad', id); await A.guardar(); A.render();
  };
  ADMIN.usuarios = () => `<h2>Usuarios</h2>${A.S.usuarios.map((u) => `<div class="card"><div class="row between"><b>${esc(u.nombre)}</b><span class="badge">${A.ROLES[u.rol]}</span></div>
      <div class="sm">Orden de rotación ${u.ordenRotacion}${u.activo ? '' : ' · inactivo'}${u.ausente ? ' · ausente' : ''}</div><button class="btn chico sec" data-a="editUsuario" data-x="${u.id}">Editar</button></div>`).join('')}
    <button class="btn block" data-a="editUsuario">+ Agregar usuario</button>`;
  ACT.editUsuario = (id) => {
    const u = id ? A.usuario(id) : { nombre: '', rol: 'VOLUNTARIO', activo: true, ordenRotacion: A.S.usuarios.length };
    A.modal(`<h2>${id ? 'Editar' : 'Nuevo'} usuario</h2><label for="uN">Nombre</label><input id="uN" value="${esc(u.nombre)}">
      <label for="uR">Rol</label><select id="uR">${Object.entries(A.ROLES).map(([k, t]) => `<option value="${k}" ${u.rol === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <label for="uO">Orden en la rotación</label><input id="uO" inputmode="numeric" value="${u.ordenRotacion}">
      <label for="uP">${id ? 'Nuevo PIN (dejar vacío para no cambiar)' : 'PIN (4 dígitos)'}</label><input id="uP" inputmode="numeric" maxlength="4" type="password">
      <label class="row"><input type="checkbox" id="uA" style="width:32px;min-height:32px" ${u.activo ? 'checked' : ''}> Activo</label>
      <div class="grid2" style="margin-top:10px"><button class="btn sec" data-a="cerrarModal">Cancelar</button><button class="btn" id="uOk">Guardar</button></div>`);
    $('#uOk').onclick = async () => {
      const pin = $('#uP').value.trim(); const d = { nombre: $('#uN').value.trim(), rol: $('#uR').value, ordenRotacion: +$('#uO').value || 0, activo: $('#uA').checked };
      if (!d.nombre) return A.toast('Escribe el nombre');
      if ((!id || pin) && !/^\d{4}$/.test(pin)) return A.toast('El PIN debe tener 4 dígitos');
      if (pin) Object.assign(d, await A.hashPin(pin));
      if (id) { A.audit('EDITA_USUARIO', 'Usuario', id, { rol: u.rol, activo: u.activo }, { rol: d.rol, activo: d.activo, pin: !!pin }); Object.assign(u, d); }
      else { const n = Object.assign({ id: L.uuid() }, d); A.S.usuarios.push(n); A.audit('CREA_USUARIO', 'Usuario', n.id); }
      await A.guardar(); A.cerrarModal(); A.render();
    };
  };
  ADMIN.items = () => {
    const tipo = A.p.tipo || 'CAMION_BOMBA'; const mom = A.p.mom || 'RONDA';
    return `<h2>Ítems de la pauta</h2><div class="grid2"><select id="itT">${Object.entries(A.CH.tipos).map(([k, t]) => `<option value="${k}" ${k === tipo ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <select id="itM">${['RONDA', 'EMERGENCIA', 'POST'].map((k) => `<option ${k === mom ? 'selected' : ''}>${k}</option>`).join('')}</select></div><button class="btn chico block" style="margin-top:6px" data-a="verItems">Ver</button>
      ${A.pauta(tipo, mom).map((it) => `<div class="card"><b>${it.orden}. ${it.critico ? '★ ' : ''}${esc(it.texto)}</b><div class="sm">${esc(it.zona || it.seccion)}</div><button class="btn chico sec" data-a="editItem" data-x="${it.id}">Editar</button></div>`).join('')}
      <button class="btn block sec" data-a="restaurarPauta">Restaurar pauta original</button>`;
  };
  ACT.verItems = () => A.go('admin', { tab: 'mas', sec: 'items', tipo: $('#itT').value, mom: $('#itM').value });
  ACT.editItem = (id) => {
    if (!A.S.pautas) A.S.pautas = JSON.parse(JSON.stringify(A.CH.items));
    const it = A.S.pautas.find((x) => x.id === id);
    A.modal(`<h2>Editar ítem</h2><label for="eT">Texto</label><textarea id="eT">${esc(it.texto)}</textarea>
      <label class="row"><input type="checkbox" id="eC" style="width:32px;min-height:32px" ${it.critico ? 'checked' : ''}> Ítem crítico ★</label>
      <label for="eB">Bueno</label><textarea id="eB">${esc(it.criterioBueno)}</textarea><label for="eR">Regular</label><textarea id="eR">${esc(it.criterioRegular)}</textarea><label for="eM">Malo</label><textarea id="eM">${esc(it.criterioMalo)}</textarea>
      ${it.momento === 'RONDA' ? `<label>Foto de referencia "bien"</label><button class="btn chico sec" id="eFB">Cambiar foto</button><label>Foto de referencia "mal"</label><button class="btn chico sec" id="eFM">Cambiar foto</button>` : ''}
      <div class="grid2" style="margin-top:10px"><button class="btn sec" data-a="cerrarModal">Cancelar</button><button class="btn" id="eOk">Guardar</button></div>`);
    const foto = (campo) => { const inp = $('#camInput'); inp.value = ''; inp.onchange = async () => { const f = inp.files[0]; if (!f) return; it[campo] = await A.procesarFoto(f, 'Referencia'); A.toast('Foto de referencia actualizada'); }; inp.click(); };
    if ($('#eFB')) { $('#eFB').onclick = () => foto('fotoBienUri'); $('#eFM').onclick = () => foto('fotoMalUri'); }
    $('#eOk').onclick = async () => {
      const antes = { texto: it.texto, critico: it.critico };
      Object.assign(it, { texto: $('#eT').value.trim(), critico: $('#eC').checked, criterioBueno: $('#eB').value, criterioRegular: $('#eR').value, criterioMalo: $('#eM').value });
      A.S.config.versionPauta = (A.S.config.versionPauta || 1) + 1; A.audit('EDITA_ITEM', 'ItemPauta', id, antes, { texto: it.texto, critico: it.critico }); await A.guardar(); A.cerrarModal(); A.render();
    };
  };
  ACT.restaurarPauta = async () => { if (await A.confirmar('¿Volver a la pauta original (checklists.json)?', 'Restaurar', 'Cancelar')) { A.S.pautas = null; A.audit('RESTAURA_PAUTA', 'ItemPauta'); await A.guardar(); A.render(); } };
  ADMIN.config = () => {
    const c = A.S.config; const pen = A.S.meta.configPendiente;
    const f = (k, t, tipo) => `<label for="cf_${k}">${t}</label><input id="cf_${k}" ${tipo === 'n' ? 'inputmode="numeric"' : ''} value="${esc(c[k])}">`;
    return `<h2>Umbrales y horarios</h2><div class="card">
      ${f('nombreCompania', 'Nombre de la compañía')}${f('compania', 'N.º de compañía', 'n')}
      ${f('turnoDiaInicio', 'Inicio turno Día (HH:MM)')}${f('turnoNocheInicio', 'Inicio turno Noche (HH:MM)')}
      ${f('toleranciaMin', 'Tolerancia de cierre (min)', 'n')}${f('diasReforzada', 'Días detenido para reinspección reforzada', 'n')}
      ${f('umbralZonaR', 'N.º de R en una zona para prioridad alta', 'n')}${f('reemplazoMin', 'Plazo de reemplazo (min)', 'n')}${f('fichaDiagHoras', 'Plazo de diagnóstico del taller (h)', 'n')}
      ${f('tareaAlertaDias', 'Alerta de tarea amarilla abierta (días)', 'n')}${f('inactividadMin', 'Cierre de sesión por inactividad (min)', 'n')}${f('pilotoInicio', 'Inicio del piloto (AAAA-MM-DD)')}
      ${pen ? `<p class="badge amar">Cambio de horario pendiente: rige desde ${esc(pen.desdeDia)}</p>` : ''}
      <button class="btn block" style="margin-top:10px" data-a="guardarConfig">Guardar</button><p class="sm">Los cambios de horario de turnos rigen desde el próximo día operativo, nunca hacia atrás.</p></div>
      ${BUILD.debug ? `<div class="card"><h3>Versión de prueba</h3><p class="sm">Solo para la presentación. Adelanta un reloj simulado.</p>
        <div class="grid2"><button class="btn warn" data-a="simular" data-x="12">Simular cambio de turno</button><button class="btn warn" data-a="simular" data-x="24">Simular cambio de día</button></div>
        <button class="btn block sec" style="margin-top:8px" data-a="simular" data-x="0">Volver a la hora real</button><button class="btn block peligro" style="margin-top:8px" data-a="borrarTodo">Borrar todos los datos</button></div>` : ''}`;
  };
  ACT.guardarConfig = async () => {
    const c = A.S.config; const v = (k) => $('#cf_' + k).value.trim(); const num = ['compania', 'toleranciaMin', 'diasReforzada', 'umbralZonaR', 'reemplazoMin', 'fichaDiagHoras', 'tareaAlertaDias', 'inactividadMin'];
    const nuevo = {}; for (const k of ['nombreCompania', 'compania', 'toleranciaMin', 'diasReforzada', 'umbralZonaR', 'reemplazoMin', 'fichaDiagHoras', 'tareaAlertaDias', 'inactividadMin', 'pilotoInicio']) nuevo[k] = num.includes(k) && k !== 'compania' ? +v(k) : v(k) || null;
    const hD = v('turnoDiaInicio'), hN = v('turnoNocheInicio');
    if (!/^\d{2}:\d{2}$/.test(hD) || !/^\d{2}:\d{2}$/.test(hN)) return A.toast('Usa el formato HH:MM');
    const antes = Object.assign({}, c); Object.assign(c, nuevo);
    if (hD !== c.turnoDiaInicio || hN !== c.turnoNocheInicio) {
      A.S.meta.configPendiente = { valores: { turnoDiaInicio: hD, turnoNocheInicio: hN }, desdeDia: L.addDays(L.diaOperativoId(now(), c), 1) };
    }
    A.audit('CAMBIO_CONFIG', 'Configuracion', null, antes, Object.assign({}, c, { pendiente: A.S.meta.configPendiente || null })); await A.guardar(); A.toast('Configuración guardada'); A.render();
  };
  ACT.simular = async (h) => {
    if (!BUILD.debug) return;
    A.offset = +h === 0 ? 0 : A.offset + (+h) * 3600000; try { localStorage.setItem('debugOffset', String(A.offset)); } catch (e) { /* ignore */ }
    A.S.meta.ultimaMarcaConfiable = now(); A.S.meta.horaInconsistente = false;
    if (+h) { await A.tick(); A.toast(`Reloj simulado adelantado ${h} h. Revisa Inicio, Flota e Historial.`, 4000); } else A.toast('Hora real restaurada (los turnos simulados quedan registrados)');
    await A.guardar(); A.render();
  };
  ACT.borrarTodo = async () => { if (await A.confirmar('¿Borrar TODOS los datos del teléfono y volver a los datos de prueba?', 'Borrar todo', 'Cancelar')) { await DB.borrarTodo(); try { localStorage.removeItem('debugOffset'); } catch (e) { /* ignore */ } location.reload(); } };
  ADMIN.qr = () => `<h2>Códigos QR</h2><div class="card"><p>Un QR por carro (solo identifica la unidad). Se exporta en PDF de 7 × 7 cm para imprimir con lámina antirreflejo.</p>
      <button class="btn block" data-a="pdfQR">🖨 Generar PDF con los QR</button></div>
    <div class="card"><p>Cartilla plastificada con los 15 ítems de cada tipo, para usar si falla el teléfono.</p><button class="btn block" data-a="cartillaPdf">🖨 Generar cartilla en PDF</button></div>`;
  ACT.pdfQR = async () => { A.toast('Generando QR…'); const d = await PDFS.codigosQR(pdfCtx(), A.S.unidades.filter((u) => !u.baja)); compartirPdf('codigos_qr.pdf', d); };

  // Respaldo .zip, restauración y CSV
  ADMIN.respaldo = () => `<h2>Respaldo y exportación</h2>
    <div class="card"><button class="btn block" data-a="respaldo">💾 Exportar respaldo .zip (datos + fotos + firmas)</button>
      <label for="resZip">Restaurar desde un respaldo .zip</label><input type="file" id="resZip" accept=".zip,application/zip"><button class="btn block sec" style="margin-top:8px" data-a="restaurar">Restaurar</button></div>
    <div class="card"><button class="btn block sec" data-a="csv">📑 Exportar inspecciones a CSV</button><button class="btn block sec" style="margin-top:8px" data-a="pdfReporteMes" data-x="${L.fechaId(now()).slice(0, 7)}">📄 Reporte del mes en PDF</button></div>`;
  ACT.respaldo = async () => {
    A.toast('Preparando respaldo…'); const z = new JSZip(); const datos = {};
    for (const c of DB.COLECCIONES) datos[c] = A.S[c]; datos.inspecciones = A.S.inspecciones;
    z.file('datos.json', JSON.stringify(datos)); const blobs = await DB.allBlobs(); const indice = [];
    for (const b of blobs) { const ext = b.data.startsWith('data:image/png') ? 'png' : b.data.startsWith('data:application/pdf') ? 'pdf' : 'jpg'; const nombre = `archivos/${indice.length}.${ext}`; z.file(nombre, b.data.split(',')[1], { base64: true }); indice.push(Object.assign({}, b, { data: undefined, archivo: nombre, mime: b.data.slice(5, b.data.indexOf(';')) })); }
    z.file('archivos.json', JSON.stringify(indice));
    const b64 = await z.generateAsync({ type: 'base64' });
    A.audit('RESPALDO', 'Sistema'); await A.guardar();
    Native.compartirArchivo(`respaldo_checkcarro_${L.fechaId(now())}.zip`, 'data:application/zip;base64,' + b64, 'Respaldo CheckCarro');
  };
  ACT.restaurar = async () => {
    const f = $('#resZip').files[0]; if (!f) return A.toast('Elige el archivo .zip');
    if (!(await A.confirmar('Restaurar reemplaza TODOS los datos actuales del teléfono. ¿Continuar?', 'Restaurar', 'Cancelar'))) return;
    try {
      const z = await JSZip.loadAsync(f); const datos = JSON.parse(await z.file('datos.json').async('string')); const indice = JSON.parse(await z.file('archivos.json').async('string'));
      await DB.borrarTodo();
      for (const b of indice) { const d = await z.file(b.archivo).async('base64'); const meta = Object.assign({}, b); delete meta.archivo; delete meta.mime; await DB.putBlob(b.key, `data:${b.mime};base64,${d}`, meta); }
      const S = Object.assign(L.emptyState(), datos); A.S = S; await DB.guardar(S);
      A.toast('Respaldo restaurado'); setTimeout(() => location.reload(), 800);
    } catch (e) { A.toast('El archivo no es un respaldo válido'); }
  };
  ACT.csv = () => {
    const items = A.S.pautas || A.CH.items; const filas = [['id', 'unidad', 'patente', 'momento', 'estado', 'semaforo', 'inicio', 'fin', 'turno', 'inspector', 'verificador', 'km_salida', 'km_retorno', 'transcrita', 'hora_inconsistente', 'salida_forzada', 'item', 'valor', 'desacuerdo', 'observacion']];
    for (const i of A.S.inspecciones) {
      const u = A.unidad(i.unidadId) || {}; const base = [i.id, u.numero, u.patente, i.momento, i.estado, i.estadoSemaforo || '', i.horaInicio ? L.fmtFechaHora(i.horaInicio) : '', i.horaFin ? L.fmtFechaHora(i.horaFin) : '', i.turnoId, A.nombre(i.inspectorId), A.nombre(i.verificadorId), i.kmSalida || '', i.kmRetorno || '', i.transcritaDeCartilla ? 'si' : '', i.horaInconsistente ? 'si' : '', i.salidaForzada ? 'si' : ''];
      const resp = Object.entries(i.respuestas || {}); if (!resp.length) filas.push(base.concat(['', '', '', '']));
      for (const [id, r] of resp) { const it = items.find((x) => x.id === id); filas.push(base.concat([it ? it.texto : id, r.valor, r.desacuerdo ? 'si' : '', r.observacion || ''])); }
    }
    const csv = '﻿' + filas.map((f) => f.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    Native.compartirArchivo(`inspecciones_${L.fechaId(now())}.csv`, 'data:text/csv;base64,' + btoa(unescape(encodeURIComponent(csv))), 'Inspecciones CSV');
  };
  ADMIN.auditoria = () => `<h2>Auditoría (últimos 100)</h2><div class="card"><table class="tabla"><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Entidad</th></tr>
    ${A.S.auditoria.slice(-100).reverse().map((e) => `<tr><td>${L.fmtFechaHora(e.timestamp)}</td><td>${esc(A.nombre(e.usuarioId))}</td><td>${esc(e.accion)}</td><td>${esc(e.entidad)}</td></tr>`).join('')}</table></div>`;

  // --------------------------------------------------------- Sincronización
  ADMIN.sync = () => {
    const f = A.S.config.firebase || {}; const pend = A.S.colaSync;
    return `<h2>Sincronización con Firebase (opcional)</h2><div class="card"><p class="sm">Sin estos datos la app funciona igual, 100 % sin internet. Con ellos, cuando haya señal sube primero las fotos (Storage) y después los registros (Firestore). Los registros solo se agregan, nunca se sobrescriben.</p>
      <label for="fbP">projectId</label><input id="fbP" value="${esc(f.projectId)}"><label for="fbK">apiKey (web)</label><input id="fbK" value="${esc(f.apiKey)}"><label for="fbB">bucket de Storage</label><input id="fbB" value="${esc(f.bucket)}" placeholder="mi-proyecto.appspot.com">
      <button class="btn block" style="margin-top:10px" data-a="guardarFb">Guardar y sincronizar</button></div>
      <div class="card"><b>Pendientes de envío: ${pend.length}</b>${pend.slice(0, 20).map((p) => `<div class="sm">${esc(p.entidad)} · intentos ${p.intentos}${p.ultimoError ? ' · ' + esc(p.ultimoError) : ''}</div>`).join('')}</div>`;
  };
  ACT.guardarFb = async () => { A.S.config.firebase = { projectId: $('#fbP').value.trim(), apiKey: $('#fbK').value.trim(), bucket: $('#fbB').value.trim() }; A.audit('CAMBIO_CONFIG', 'Configuracion', 'firebase'); await A.guardar(); A.sync(); A.render(); };
  let sincronizando = false;
  A.sync = async function () {
    const f = A.S && A.S.config.firebase;
    if (sincronizando || !f || !f.projectId || !f.apiKey || !(await Native.online())) return;
    sincronizando = true; let cambios = false;
    try {
      for (const q of A.S.colaSync.slice()) {
        if (q.proximo && q.proximo > Date.now()) continue;
        try {
          const obj = buscar(q.entidad, q.entidadId); if (!obj) { quitar(q); continue; }
          if (q.entidad === 'inspeccion') {
            for (const r of Object.values(obj.respuestas || {})) {
              if (!r.fotoKey) continue; const b = await DB.getBlob(r.fotoKey); if (!b || b.sincronizado) continue;
              if (f.bucket) {
                const bytes = Uint8Array.from(atob(b.data.split(',')[1]), (c) => c.charCodeAt(0));
                const res = await fetch(`https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(f.bucket)}/o?uploadType=media&name=${encodeURIComponent(r.fotoKey)}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: bytes });
                if (!res.ok) throw new Error('Storage ' + res.status);
              }
              await DB.marcarBlob(r.fotoKey, { sincronizado: true });
            }
          }
          const col = { inspeccion: 'inspecciones', ficha: 'fichas', decision: 'decisiones', nota: 'notasCorreccion' }[q.entidad] || q.entidad;
          const docId = q.entidad === 'decision' || q.entidad === 'ficha' ? `${q.entidadId}_${q.id}` : q.entidadId;
          const res = await fetch(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(f.projectId)}/databases/(default)/documents/${col}?documentId=${encodeURIComponent(docId)}&key=${encodeURIComponent(f.apiKey)}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fields: { json: { stringValue: JSON.stringify(obj) }, deviceId: { stringValue: A.S.meta.deviceId }, compania: { stringValue: String(A.S.config.compania) }, creado: { timestampValue: new Date().toISOString() } } }),
          });
          if (!res.ok && res.status !== 409) throw new Error('Firestore ' + res.status);
          const fechaSrv = Date.parse(res.headers.get('date') || '');
          if (fechaSrv && A.S.meta.horaInconsistente && Math.abs(fechaSrv - Date.now()) < 5 * 60000) L.confirmarHora(A.S, now());
          if (q.entidad === 'inspeccion') obj.sincronizado = true;
          quitar(q); cambios = true;
        } catch (e) {
          q.intentos++; q.ultimoError = String(e.message || e).slice(0, 80); q.proximo = Date.now() + Math.min(60, 2 ** q.intentos) * 60000; cambios = true;
        }
      }
    } finally { sincronizando = false; if (cambios) { await A.guardar(); if (A.user && !A.insp) A.render(); } }
  };
  function buscar(ent, id) {
    if (ent === 'inspeccion' || ent === 'decision') return A.S.inspecciones.find((x) => x.id === id);
    if (ent === 'ficha') return A.S.fichas.find((x) => x.id === id);
    if (ent === 'nota') return A.S.notasCorreccion.find((x) => x.id === id);
    return null;
  }
  function quitar(q) { const k = A.S.colaSync.indexOf(q); if (k >= 0) A.S.colaSync.splice(k, 1); }
})();
