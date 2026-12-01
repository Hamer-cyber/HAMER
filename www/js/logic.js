/*
 * CheckCarro Bomberos — lógica de negocio pura (sin interfaz ni base de datos).
 * Semáforo, desacuerdo, reiteraciones, estado de la unidad, turnos y días operativos
 * en America/Santiago, RolloverManager idempotente, rachas e indicadores.
 * Se usa en la app (window.Logic) y en las pruebas de Node (require).
 */
(function (root, factory) {
  const L = factory();
  if (typeof module === 'object' && module.exports) module.exports = L;
  else root.Logic = L;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TZ = 'America/Santiago';
  const MIN = 60000, HORA = 3600000, DIA_MS = 86400000;

  const DEFAULT_CONFIG = {
    compania: '4',
    nombreCompania: '4ª Compañía',
    turnoDiaInicio: '08:00',
    turnoNocheInicio: '20:00',
    toleranciaMin: 30,
    diasReforzada: 7,
    inactividadMin: 10,
    borradorHoras: 2,
    retencionFotosDias: 90,
    retencionPdfDias: 7,
    hitos: [7, 30, 100, 365],
    umbralZonaR: 3,
    reemplazoMin: 30,
    tareaAlertaDias: 7,
    fichaDiagHoras: 24,
    horaRetrocesoMin: 5,
    horaSaltoHoras: 24,
    ventanaReiteracionDias: 30,
    pilotoInicio: null,
    firebase: { projectId: '', apiKey: '', bucket: '' },
  };

  // ------------------------------------------------------------------ fechas
  let _dtf = null;
  function dtf() {
    if (!_dtf) {
      _dtf = new Intl.DateTimeFormat('en-CA', {
        timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
      });
    }
    return _dtf;
  }
  function parts(ms) {
    const o = {};
    for (const p of dtf().formatToParts(new Date(ms))) o[p.type] = p.value;
    return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, s: +o.second };
  }
  function offsetAt(ms) {
    const p = parts(ms);
    return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000;
  }
  /** Hora local de Santiago → epoch millis UTC. */
  function zonedToUtc(y, m, d, h, mi) {
    const guess = Date.UTC(y, m - 1, d, h, mi);
    const off1 = offsetAt(guess);
    let t = guess - off1;
    const off2 = offsetAt(t);
    if (off2 !== off1) t = guess - off2;
    return t;
  }
  const pad = (n) => String(n).padStart(2, '0');
  function fechaId(ms) { const p = parts(ms); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; }
  function addDays(id, n) {
    const [y, m, d] = id.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  }
  function weekday(id) { const [y, m, d] = id.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); }
  function hm(str) { const [h, m] = String(str).split(':').map(Number); return { h, m }; }
  function fmtHora(ms) { const p = parts(ms); return `${pad(p.h)}:${pad(p.mi)}`; }
  function fmtFecha(ms) { const p = parts(ms); return `${pad(p.d)}-${pad(p.m)}-${p.y}`; }
  function fmtFechaHora(ms) { return `${fmtFecha(ms)} ${fmtHora(ms)}`; }

  // ------------------------------------------------- turnos y día operativo
  function diaBounds(diaId, cfg) {
    const c = cfg || DEFAULT_CONFIG; const di = hm(c.turnoDiaInicio);
    const [y, m, d] = diaId.split('-').map(Number);
    const n = addDays(diaId, 1).split('-').map(Number);
    return { inicio: zonedToUtc(y, m, d, di.h, di.m), fin: zonedToUtc(n[0], n[1], n[2], di.h, di.m) };
  }
  function turnoInfo(turnoId, cfg) {
    const c = cfg || DEFAULT_CONFIG;
    const diaId = turnoId.slice(0, 10); const tipo = turnoId.endsWith('-D') ? 'DIA' : 'NOCHE';
    const b = diaBounds(diaId, c); const no = hm(c.turnoNocheInicio);
    const [y, m, d] = diaId.split('-').map(Number);
    const medio = zonedToUtc(y, m, d, no.h, no.m);
    return tipo === 'DIA'
      ? { id: turnoId, diaOperativoId: diaId, tipo, inicio: b.inicio, fin: medio }
      : { id: turnoId, diaOperativoId: diaId, tipo, inicio: medio, fin: b.fin };
  }
  function diaOperativoId(ms, cfg) {
    const c = cfg || DEFAULT_CONFIG; const p = parts(ms); const di = hm(c.turnoDiaInicio);
    const id = `${p.y}-${pad(p.m)}-${pad(p.d)}`;
    return (p.h * 60 + p.mi < di.h * 60 + di.m) ? addDays(id, -1) : id;
  }
  function turnoAt(ms, cfg) {
    const c = cfg || DEFAULT_CONFIG; const dia = diaOperativoId(ms, c);
    const t = turnoInfo(dia + '-D', c);
    return ms < t.fin ? t : turnoInfo(dia + '-N', c);
  }
  function nextTurnoId(id) { return id.endsWith('-D') ? id.slice(0, 10) + '-N' : addDays(id.slice(0, 10), 1) + '-D'; }
  function prevTurnoId(id) { return id.endsWith('-N') ? id.slice(0, 10) + '-D' : addDays(id.slice(0, 10), -1) + '-N'; }

  // ---------------------------------------------------------- semáforo
  const SEV = { B: 0, R: 1, M: 2 };
  function masSevero(a, b) { if (!a) return b; if (!b) return a; return SEV[a] >= SEV[b] ? a : b; }
  /** Regla de desacuerdo: se guarda la más severa y se marca desacuerdo. */
  function aplicarDesacuerdo(valorLector, valorVerificador) {
    if (!valorVerificador || valorVerificador === valorLector) return { valor: valorLector, desacuerdo: false };
    return { valor: masSevero(valorLector, valorVerificador), desacuerdo: true, valorLector, valorVerificador };
  }
  /**
   * items: ítems de la pauta (con critico y zona); respuestas: { itemId: { valor } }
   * VERDE: todo B. AMARILLO: algún R o un no crítico en M, sin ★ en M. ROJO: algún ★ en M.
   */
  function calcularSemaforo(items, respuestas, cfg) {
    const c = cfg || DEFAULT_CONFIG;
    let rojo = false, amarillo = false; const rPorZona = {}; const faltantes = []; const hallazgos = [];
    for (const it of items) {
      const v = respuestas[it.id] && respuestas[it.id].valor;
      if (!v) { faltantes.push(it.id); continue; }
      if (v === 'M') { if (it.critico) rojo = true; else amarillo = true; hallazgos.push(it.id); }
      if (v === 'R') { amarillo = true; hallazgos.push(it.id); const z = it.zona || it.seccion || '-'; rPorZona[z] = (rPorZona[z] || 0) + 1; }
    }
    const estado = rojo ? 'ROJO' : amarillo ? 'AMARILLO' : 'VERDE';
    const prioridadAlta = estado === 'AMARILLO' && Object.values(rPorZona).some((n) => n >= c.umbralZonaR);
    return { completo: faltantes.length === 0, faltantes, estado, prioridadAlta, hallazgos };
  }
  const SEMAFORO_TXT = {
    VERDE: { simbolo: '✓', titulo: 'APROBADO', detalle: 'Operativo' },
    AMARILLO: { simbolo: '!', titulo: 'OBSERVADO', detalle: 'Operativo con observación' },
    ROJO: { simbolo: '✕', titulo: 'INHABILITADO', detalle: 'Inhabilitado y derivado a evaluación técnica' },
    GRIS: { simbolo: '–', titulo: 'SIN INSPECCIÓN', detalle: 'Sin inspección vigente' },
  };
  function puedeCerrar(insp, items) {
    const s = calcularSemaforo(items, insp.respuestas || {});
    const errores = [];
    if (!s.completo) errores.push(`Quedan ${s.faltantes.length} ítems por calificar`);
    for (const it of items) {
      const r = (insp.respuestas || {})[it.id];
      if (!r) continue;
      if ((r.valor === 'R' || r.valor === 'M') && !r.fotoKey && !insp.transcritaDeCartilla && insp.momento !== 'EMERGENCIA' && insp.momento !== 'POST') errores.push(`Toma la foto del ítem "${it.texto}"`);
      if (r.valor === 'M' && !(r.observacion || '').trim()) errores.push(`Escribe la observación del ítem "${it.texto}"`);
    }
    if (!insp.firmaInspector) errores.push('Firma del inspector pendiente');
    if (!insp.firmaVerificador) errores.push('Firma del verificador pendiente');
    return { ok: errores.length === 0, errores, semaforo: s };
  }

  // ----------------------------------------------------- consultas de estado
  const esRonda = (i) => i.momento === 'RONDA' || i.momento === 'REFORZADA';
  function inspeccionesUnidad(S, unidadId) {
    return S.inspecciones.filter((i) => i.unidadId === unidadId && i.estado === 'CERRADA')
      .sort((a, b) => a.horaFin - b.horaFin);
  }
  function ultimaRonda(S, unidadId, antesDe) {
    const l = inspeccionesUnidad(S, unidadId).filter((i) => esRonda(i) && (!antesDe || i.horaFin <= antesDe));
    return l[l.length - 1] || null;
  }
  function rondaCuenta(S, unidadId, turnoId) {
    return S.inspecciones.some((i) => i.unidadId === unidadId && i.turnoId === turnoId && esRonda(i) && i.estado === 'CERRADA');
  }
  /** Turno al que se asigna una ronda nueva (tolerancia de cierre del turno anterior). */
  function turnoParaRonda(S, unidadId, now, cfg) {
    const c = cfg || S.config || DEFAULT_CONFIG; const cur = turnoAt(now, c);
    const prev = prevTurnoId(cur.id); const T = S.turnos[prev];
    if (T && now < cur.inicio + c.toleranciaMin * MIN && (T.programadas || []).includes(unidadId) && !rondaCuenta(S, unidadId, prev)) return prev;
    return cur.id;
  }
  function fichasAbiertas(S, unidadId) { return S.fichas.filter((f) => f.unidadId === unidadId && f.estado !== 'LIBERADO'); }

  /** Estado visible de la unidad (semáforo vigente y si puede salir). */
  function estadoUnidad(S, u, now, cfg) {
    const c = cfg || S.config || DEFAULT_CONFIG;
    const ultima = inspeccionesUnidad(S, u.id).filter((i) => i.momento !== 'EMERGENCIA').pop() || null;
    const ultimoColor = ultima ? ultima.estadoSemaforo : null;
    const fichas = fichasAbiertas(S, u.id);
    const enTaller = fichas.some((f) => f.estado === 'EN_TALLER');
    const cur = turnoAt(now, c);
    const vigente = S.inspecciones.filter((i) => i.unidadId === u.id && esRonda(i) && i.estado === 'CERRADA' && i.turnoId === cur.id).sort((a, b) => a.horaFin - b.horaFin).pop();
    let r;
    if (u.postPendiente) r = { color: ultimoColor || 'GRIS', apto: false, motivo: 'Post-emergencia pendiente' };
    else if (u.bloqueoRojo || fichas.some((f) => f.criticidad === 'ROJO')) r = { color: 'ROJO', apto: false, motivo: enTaller ? 'En taller' : (u.requiereReforzada ? 'Requiere reinspección reforzada' : 'Inhabilitado: ficha de taller abierta') };
    else if (!vigente) r = { color: 'GRIS', apto: 'AVISO', motivo: 'Sin inspección vigente', vencido: ultimoColor };
    else if (vigente.estadoSemaforo === 'ROJO') r = { color: 'ROJO', apto: false, motivo: 'Inhabilitado' };
    else r = { color: vigente.estadoSemaforo, apto: vigente.autorizadoPorId ? true : 'PENDIENTE', motivo: vigente.autorizadoPorId ? 'Salida autorizada' : 'Pendiente de autorización del capitán', inspeccion: vigente };
    r.enTaller = enTaller; r.ultima = ultima;
    if (vigente && vigente.salidaForzada) r.forzada = true;
    return r;
  }
  /** Texto de pendientes de este turno para la pantalla Inicio. */
  function pendienteUnidad(S, u, now, cfg) {
    const c = cfg || S.config || DEFAULT_CONFIG;
    if (u.postPendiente) return 'Post-emergencia pendiente';
    if (fichasAbiertas(S, u.id).some((f) => f.estado === 'EN_TALLER')) return 'En taller';
    if (u.bloqueoRojo && !u.requiereReforzada) return 'Inhabilitado: ficha de taller abierta';
    const t = turnoParaRonda(S, u.id, now, c);
    if (!rondaCuenta(S, u.id, t)) return u.requiereReforzada ? 'Reinspección reforzada' : 'Ronda pendiente';
    return 'Al día';
  }

  // ------------------------------------------------------- reiteraciones
  function reiteraciones(S, unidadId, now, cfg) {
    const c = cfg || S.config || DEFAULT_CONFIG;
    const rondas = inspeccionesUnidad(S, unidadId).filter(esRonda);
    const consecutivas = [];
    if (rondas.length >= 2) {
      const a = rondas[rondas.length - 2], b = rondas[rondas.length - 1];
      for (const [id, r] of Object.entries(b.respuestas || {})) {
        if (r.valor === 'R' && r.critico && a.respuestas[id] && a.respuestas[id].valor === 'R') consecutivas.push(id);
      }
    }
    const desde = now - c.ventanaReiteracionDias * DIA_MS; const cuenta = {};
    for (const i of inspeccionesUnidad(S, unidadId)) {
      if (i.horaFin < desde) continue;
      for (const [id, r] of Object.entries(i.respuestas || {})) if (r.valor === 'R' || r.valor === 'M') cuenta[id] = (cuenta[id] || 0) + 1;
    }
    const en30 = Object.entries(cuenta).filter(([, n]) => n >= 2).map(([itemId, n]) => ({ itemId, n }));
    return { consecutivas, en30 };
  }

  // ------------------------------------------------------------- utilidades
  function uuid() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => { const r = Math.random() * 16 | 0; return (ch === 'x' ? r : (r & 0x3 | 0x8)).toString(16); });
  }
  function emptyState(cfg) {
    return {
      meta: { ultimoTurnoAbierto: null, ultimaMarcaConfiable: null, horaInconsistente: false, diasInconsistentes: [], rotacionIdx: 0, deviceId: uuid(), reportes: {} },
      config: Object.assign({}, DEFAULT_CONFIG, cfg || {}),
      unidades: [], usuarios: [], turnos: {}, dias: {}, inspecciones: [], fichas: [], tareas: [],
      rachas: [], insignias: [], alertas: [], auditoria: [], pausas: {}, salidas: [], fallasSorpresivas: [],
      fallasManual: [], notasCorreccion: [], colaSync: [], reemplazos: [],
    };
  }
  function alerta(S, now, para, texto, extra) {
    const a = Object.assign({ id: uuid(), para, texto, fecha: now, leida: false }, extra || {});
    S.alertas.push(a); return a;
  }

  // --------------------------------------------------------------- rachas
  function getRacha(S, tipo, sujetoId) {
    let r = S.rachas.find((x) => x.tipo === tipo && x.sujetoId === sujetoId);
    if (!r) { r = { id: uuid(), tipo, sujetoId, actual: 0, record: 0, fechaRecord: null, ultimoDiaEvaluado: null, estado: 'ACTIVA', historial: [] }; S.rachas.push(r); }
    return r;
  }
  /** resultado: CUMPLE | NO_CUMPLE | PAUSA. clave: día o turno evaluado (idempotencia). */
  function aplicarRacha(S, tipo, sujetoId, resultado, clave, now, etiqueta) {
    const r = getRacha(S, tipo, sujetoId);
    if (r.evaluados && r.evaluados.includes(clave)) return r;
    r.evaluados = (r.evaluados || []).concat(clave).slice(-60);
    r.ultimoDiaEvaluado = clave;
    if (resultado === 'PAUSA') { r.estado = 'PAUSA'; return r; }
    r.estado = 'ACTIVA';
    if (resultado === 'CUMPLE') {
      r.actual += 1;
      if (r.actual > r.record) { r.record = r.actual; r.fechaRecord = clave; }
      const hitos = (S.config && S.config.hitos) || DEFAULT_CONFIG.hitos;
      if (hitos.includes(r.actual) && tipo !== 'PERSONAL') {
        const texto = tipo === 'CARRO'
          ? `¡${r.actual} días sin fallas sorpresivas en la ${etiqueta}!`
          : `¡${r.actual} días seguidos con todas las inspecciones al día en la ${etiqueta}!`;
        S.insignias.push({ id: uuid(), rachaId: r.id, hito: r.actual, fecha: now, texto });
        alerta(S, now, 'TODOS', texto, { tipo: 'RECONOCIMIENTO' });
      } else if (hitos.includes(r.actual)) {
        S.insignias.push({ id: uuid(), rachaId: r.id, hito: r.actual, fecha: now, texto: `${r.actual} turnos seguidos como inspector del día`, privada: true, usuarioId: sujetoId });
      }
    } else {
      if (r.actual > 0) r.historial.push({ fin: clave, valor: r.actual });
      r.actual = 0;
    }
    return r;
  }

  // ----------------------------------------------------------- rollover
  function rotables(S) {
    return S.usuarios.filter((u) => u.activo && !u.ausente && (u.rol === 'MAQUINISTA' || u.rol === 'CUARTELERO' || u.rol === 'VOLUNTARIO'))
      .sort((a, b) => (a.ordenRotacion || 0) - (b.ordenRotacion || 0));
  }
  function unidadesProgramables(S) {
    return S.unidades.filter((u) => u.activo && !u.baja && !u.fueraServicio && !fichasAbiertas(S, u.id).some((f) => f.estado === 'EN_TALLER'));
  }
  function abrirTurno(S, turnoId, now) {
    if (S.turnos[turnoId]) return S.turnos[turnoId];
    const c = S.config; const info = turnoInfo(turnoId, c);
    const lista = rotables(S); let inspectorId = null, verificadorId = null;
    if (lista.length) {
      const i = S.meta.rotacionIdx % lista.length;
      inspectorId = lista[i].id; verificadorId = lista.length > 1 ? lista[(i + 1) % lista.length].id : null;
      S.meta.rotacionIdx = (S.meta.rotacionIdx + 1) % Math.max(lista.length, 1);
    }
    const T = Object.assign(info, { inspectorId, verificadorId, programadas: unidadesProgramables(S).map((u) => u.id), cerrado: false, abiertoEn: now });
    S.turnos[turnoId] = T;
    if (!S.dias[info.diaOperativoId]) {
      const b = diaBounds(info.diaOperativoId, c);
      S.dias[info.diaOperativoId] = { id: info.diaOperativoId, inicio: b.inicio, fin: b.fin, estado: 'ABIERTO' };
    }
    return T;
  }
  function cerrarTurno(S, T, now, eventos) {
    if (T.cerrado) return;
    let realizadas = 0;
    for (const uid of T.programadas) {
      if (rondaCuenta(S, uid, T.id)) { realizadas++; continue; }
      const enCurso = S.inspecciones.some((i) => i.unidadId === uid && i.turnoId === T.id && esRonda(i) && i.estado === 'EN_CURSO');
      if (enCurso) continue;
      S.inspecciones.push({ id: uuid(), unidadId: uid, turnoId: T.id, momento: 'RONDA', estado: 'NO_REALIZADA', fecha: T.inicio, horaInicio: null, horaFin: T.fin, respuestas: {}, deviceId: S.meta.deviceId, sincronizado: false });
    }
    T.realizadas = realizadas; T.cerrado = true; T.cerradoEn = now;
    if (T.inspectorId) {
      const res = S.pausas[T.diaOperativoId] ? 'PAUSA' : (realizadas === T.programadas.length && T.programadas.length > 0 ? 'CUMPLE' : (T.programadas.length === 0 ? 'PAUSA' : 'NO_CUMPLE'));
      aplicarRacha(S, 'PERSONAL', T.inspectorId, res, T.id, now);
    }
    eventos.push({ tipo: 'TURNO_CERRADO', turnoId: T.id });
  }
  function cerrarDia(S, diaId, now, eventos) {
    const D = S.dias[diaId]; if (!D || D.estado === 'CERRADO') return;
    const c = S.config;
    const turnos = [S.turnos[diaId + '-D'], S.turnos[diaId + '-N']].filter(Boolean);
    const insp = S.inspecciones.filter((i) => turnos.some((t) => t.id === i.turnoId));
    const rondas = insp.filter((i) => esRonda(i) && i.estado === 'CERRADA');
    D.programadas = turnos.reduce((a, t) => a + t.programadas.length, 0);
    D.realizadas = turnos.reduce((a, t) => a + (t.realizadas || 0), 0);
    D.hallazgos = rondas.reduce((a, i) => a + Object.values(i.respuestas || {}).filter((r) => r.valor !== 'B').length, 0);
    D.tiempoPromedio = rondas.length ? rondas.reduce((a, i) => a + (i.horaFin - i.horaInicio), 0) / rondas.length / MIN : null;
    const pausa = S.pausas[diaId]; D.pausa = !!pausa; D.motivoPausa = pausa ? pausa.motivo : null;
    const inconsistente = S.meta.diasInconsistentes.includes(diaId);

    // Racha de la compañía
    const activas = S.unidades.filter((u) => u.activo && !u.baja);
    let resCia;
    if (pausa || inconsistente || D.programadas === 0) resCia = 'PAUSA';
    else {
      const todas = turnos.every((t) => t.programadas.every((uid) => rondaCuenta(S, uid, t.id)));
      const sinPost = !activas.some((u) => u.postPendiente);
      resCia = todas && sinPost && turnos.length === 2 ? 'CUMPLE' : 'NO_CUMPLE';
    }
    aplicarRacha(S, 'COMPANIA', c.compania, resCia, diaId, now, `${c.nombreCompania || 'compañía'}`);

    // Racha de cada carro "sin fallas sorpresivas"
    for (const u of activas) {
      let res;
      const enTaller = fichasAbiertas(S, u.id).some((f) => f.estado === 'EN_TALLER');
      if (pausa || inconsistente || enTaller || u.fueraServicio) res = 'PAUSA';
      else if (S.fallasSorpresivas.some((f) => f.unidadId === u.id && f.diaId === diaId)) res = 'NO_CUMPLE';
      else if (!S.inspecciones.some((i) => i.unidadId === u.id && turnos.some((t) => t.id === i.turnoId) && i.estado === 'CERRADA')) res = 'NO_CUMPLE';
      else res = 'CUMPLE';
      aplicarRacha(S, 'CARRO', u.id, res, diaId, now, u.numero);
    }

    // Días detenido
    for (const u of activas) {
      const salio = S.salidas.some((s) => s.unidadId === u.id && s.diaId === diaId);
      if (salio) u.diasDetenido = 0;
      else u.diasDetenido = (u.diasDetenido || 0) + 1;
      if (u.diasDetenido >= c.diasReforzada) u.requiereReforzada = true;
    }

    // Vencimientos
    for (const f of S.fichas) {
      if (f.estado === 'PENDIENTE' && !f.fechaDiagnostico && now - f.fechaIngreso > c.fichaDiagHoras * HORA && !f.alerta24) {
        f.alerta24 = true; alerta(S, now, 'COMANDANCIA', `Ficha de taller de ${unidadTxt(S, f.unidadId)} lleva más de ${c.fichaDiagHoras} h sin diagnóstico`);
      }
    }
    for (const t of S.tareas) {
      if (t.estado === 'ABIERTA' && now - t.fecha > c.tareaAlertaDias * DIA_MS && !t.alerta7) {
        t.alerta7 = true; alerta(S, now, 'CAPITAN', `Tarea de seguimiento de ${unidadTxt(S, t.unidadId)} abierta hace más de ${c.tareaAlertaDias} días`);
      }
    }
    D.estado = 'CERRADO'; D.cerradoEn = now;
    eventos.push({ tipo: 'DIA_CERRADO', diaId });
    eventos.push({ tipo: 'LIMPIEZA' }); eventos.push({ tipo: 'SYNC' });

    const siguiente = addDays(diaId, 1);
    if (weekday(siguiente) === 1 && !S.meta.reportes['S' + siguiente]) { S.meta.reportes['S' + siguiente] = now; eventos.push({ tipo: 'REPORTE_SEMANAL', desde: addDays(siguiente, -7), hasta: diaId }); }
    if (siguiente.endsWith('-01') && !S.meta.reportes['M' + siguiente]) { S.meta.reportes['M' + siguiente] = now; eventos.push({ tipo: 'REPORTE_MENSUAL', mes: diaId.slice(0, 7) }); }
    if (c.pilotoInicio && !S.meta.lineaBase && siguiente >= addDays(c.pilotoInicio, 28)) {
      S.meta.lineaBase = indicadores(S, { desde: c.pilotoInicio, hasta: diaId }); S.meta.lineaBase.fijadaEn = now;
      eventos.push({ tipo: 'LINEA_BASE' });
    }
    // Cambios de horario: rigen desde el próximo día operativo
    if (S.meta.configPendiente && S.meta.configPendiente.desdeDia <= siguiente) {
      Object.assign(S.config, S.meta.configPendiente.valores); delete S.meta.configPendiente;
      eventos.push({ tipo: 'CONFIG_APLICADA' });
    }
  }
  function unidadTxt(S, id) { const u = S.unidades.find((x) => x.id === id); return u ? `${u.numero} (${u.patente})` : 'unidad'; }

  function revisarReloj(S, now, eventos) {
    const c = S.config; const last = S.meta.ultimaMarcaConfiable;
    if (last != null && (now < last - c.horaRetrocesoMin * MIN || now > last + c.horaSaltoHoras * HORA)) {
      if (!S.meta.horaInconsistente) eventos.push({ tipo: 'HORA_INCONSISTENTE', antes: last, ahora: now });
      S.meta.horaInconsistente = true;
      const d = diaOperativoId(now, c);
      if (!S.meta.diasInconsistentes.includes(d)) S.meta.diasInconsistentes.push(d);
      return false;
    }
    if (!S.meta.horaInconsistente) S.meta.ultimaMarcaConfiable = Math.max(last || 0, now);
    return true;
  }
  /** Confirmación de hora (servidor o capitán): limpia la marca de hora inconsistente. */
  function confirmarHora(S, horaConfirmada) {
    S.meta.horaInconsistente = false; S.meta.ultimaMarcaConfiable = horaConfirmada;
    S.meta.diasInconsistentes = [];
    for (const i of S.inspecciones) if (i.horaInconsistente) i.horaConfirmada = true;
  }

  /**
   * RolloverManager: procesa en orden cronológico todos los cambios de turno y de día
   * pendientes hasta `now`. Idempotente: la llave es el ID del turno o del día.
   */
  function rollover(S, now) {
    const eventos = []; const c = S.config;
    revisarReloj(S, now, eventos);
    const cur = turnoAt(now, c);
    if (!S.meta.ultimoTurnoAbierto) { abrirTurno(S, cur.id, now); S.meta.ultimoTurnoAbierto = cur.id; eventos.push({ tipo: 'TURNO_ABIERTO', turnoId: cur.id }); }
    else {
      let guard = 0;
      while (S.meta.ultimoTurnoAbierto < cur.id && guard++ < 2000) {
        const sig = nextTurnoId(S.meta.ultimoTurnoAbierto);
        const T = abrirTurno(S, sig, now); S.meta.ultimoTurnoAbierto = sig;
        // Marca reforzada para carros detenidos o liberados del taller
        eventos.push({ tipo: 'TURNO_ABIERTO', turnoId: sig, inspectorId: T.inspectorId, verificadorId: T.verificadorId });
      }
    }
    // Cierre de turnos (fin + tolerancia) y de días, en orden
    const pend = Object.values(S.turnos).filter((t) => !t.cerrado && now >= t.fin + c.toleranciaMin * MIN).sort((a, b) => a.inicio - b.inicio);
    for (const T of pend) {
      cerrarTurno(S, T, now, eventos);
      if (T.tipo === 'NOCHE') cerrarDia(S, T.diaOperativoId, now, eventos);
    }
    // Reemplazos sin asignar
    for (const r of S.reemplazos) {
      if (!r.asignado && now - r.solicitado > c.reemplazoMin * MIN && (!r.ultimaAlerta || now - r.ultimaAlerta > 10 * MIN)) {
        r.ultimaAlerta = now; alerta(S, now, 'COMANDANCIA', `Reemplazo para ${unidadTxt(S, r.unidadId)} sin asignar (más de ${c.reemplazoMin} min)`);
      }
    }
    // Borradores inactivos > 2 h → INTERRUMPIDA
    for (const i of S.inspecciones) {
      if (i.estado === 'EN_CURSO' && now - (i.ultimaActividad || i.horaInicio) > c.borradorHoras * HORA) { i.estado = 'INTERRUMPIDA'; eventos.push({ tipo: 'INTERRUMPIDA', id: i.id }); }
    }
    return eventos;
  }

  // ------------------------------------------- cierre de una inspección
  /**
   * Cierra una inspección con doble firma: calcula semáforo, ficha de taller,
   * tareas de seguimiento, fallas sorpresivas, bloqueos. Devuelve el resumen.
   */
  function cerrarInspeccion(S, insp, items, now) {
    const c = S.config; const chk = puedeCerrar(insp, items);
    if (!chk.ok) return { ok: false, errores: chk.errores };
    const u = S.unidades.find((x) => x.id === insp.unidadId);
    for (const it of items) if (insp.respuestas[it.id]) { insp.respuestas[it.id].critico = it.critico; insp.respuestas[it.id].zona = it.zona; }
    insp.estado = 'CERRADA'; insp.horaFin = now; insp.estadoSemaforo = chk.semaforo.estado; insp.prioridadAlta = chk.semaforo.prioridadAlta;
    if (S.meta.horaInconsistente) insp.horaInconsistente = true;
    const out = { ok: true, semaforo: chk.semaforo, ficha: null, tareas: [], sorpresivas: [], reiteraciones: null };
    const diaId = S.turnos[insp.turnoId] ? S.turnos[insp.turnoId].diaOperativoId : diaOperativoId(now, c);

    if (insp.momento === 'EMERGENCIA' || insp.momento === 'POST') {
      // Falla sorpresiva: M en emergencia/post en un ítem que estaba en B en la última ronda
      const ronda = ultimaRonda(S, u.id, insp.horaInicio || now);
      for (const it of items) {
        const r = insp.respuestas[it.id];
        if (!r || r.valor !== 'M' || !(it.relRonda || []).length || !ronda) continue;
        const ids = it.relRonda.map((n) => `${u.tipo}-RONDA-${n}`).filter((id) => ronda.respuestas[id]);
        if (ids.length && ids.every((id) => ronda.respuestas[id].valor === 'B')) {
          const f = { id: uuid(), unidadId: u.id, diaId, itemId: it.id, inspeccionId: insp.id, fecha: now };
          S.fallasSorpresivas.push(f); out.sorpresivas.push(f);
        }
      }
      if (insp.momento === 'POST') { u.postPendiente = false; insp.kmRetorno && (u.ultimoKm = insp.kmRetorno); }
    }
    if (chk.semaforo.estado === 'ROJO') {
      u.bloqueoRojo = true;
      const hall = chk.semaforo.hallazgos.map((id) => { const it = items.find((x) => x.id === id); return { itemId: id, texto: it.texto, zona: it.zona, critico: it.critico, valor: insp.respuestas[id].valor, observacion: insp.respuestas[id].observacion || '', fotoKey: insp.respuestas[id].fotoKey || null }; });
      const ficha = { id: uuid(), inspeccionId: insp.id, unidadId: u.id, hallazgos: hall, criticidad: 'ROJO', estado: 'PENDIENTE', fechaIngreso: now, fechaDiagnostico: null, fechaLiberacion: null };
      S.fichas.push(ficha); out.ficha = ficha;
      alerta(S, now, 'COMANDANCIA', `ALERTA ROJA: ${unidadTxt(S, u.id)} inhabilitado. Asignar reemplazo en ≤ ${c.reemplazoMin} min.`, { tipo: 'ROJA', unidadId: u.id });
      alerta(S, now, 'TALLER', `Nueva ficha de ingreso: ${unidadTxt(S, u.id)}`, { unidadId: u.id });
    } else if (chk.semaforo.estado === 'AMARILLO') {
      for (const id of chk.semaforo.hallazgos) {
        const t = { id: uuid(), inspeccionId: insp.id, unidadId: u.id, itemId: id, estado: 'ABIERTA', fecha: now, prioridadAlta: chk.semaforo.prioridadAlta };
        S.tareas.push(t); out.tareas.push(t);
      }
      alerta(S, now, 'CAPITAN', `${unidadTxt(S, u.id)} quedó OBSERVADO${chk.semaforo.prioridadAlta ? ' (prioridad alta)' : ''}.`, { unidadId: u.id });
    }
    if (insp.momento === 'REFORZADA' && chk.semaforo.estado !== 'ROJO') {
      for (const f of S.fichas) if (f.unidadId === u.id && f.estado === 'REPARADO') { f.estado = 'LIBERADO'; f.fechaLiberacion = now; }
      if (!fichasAbiertas(S, u.id).length) u.bloqueoRojo = false;
      u.requiereReforzada = false; u.diasDetenido = 0;
    }
    if (esRonda(insp)) {
      u.ultimaInspeccion = now; if (insp.kmSalida) u.ultimoKm = Math.max(u.ultimoKm || 0, insp.kmSalida);
      const rei = reiteraciones(S, u.id, now, c); out.reiteraciones = rei;
      if (rei.consecutivas.length) alerta(S, now, 'CAPITAN', `Reiteración en ${unidadTxt(S, u.id)}: ítem crítico en Regular dos veces seguidas. Se avisa al taller (mantención preventiva).`, { unidadId: u.id });
    }
    return out;
  }

  /** Taller cambia el estado de la ficha. REPARADO exige reinspección reforzada. */
  function cambiarEstadoFicha(S, ficha, nuevo, now) {
    const u = S.unidades.find((x) => x.id === ficha.unidadId);
    ficha.estado = nuevo;
    if (nuevo === 'EN_TALLER' && !ficha.fechaDiagnostico) ficha.fechaDiagnostico = now;
    if (nuevo === 'REPARADO') { u.requiereReforzada = true; if (!ficha.fechaDiagnostico) ficha.fechaDiagnostico = now; }
    return ficha;
  }
  /** Registro de una salida (emergencia): exige post-emergencia y reinicia días detenido. */
  function registrarSalida(S, unidadId, now, extra) {
    const u = S.unidades.find((x) => x.id === unidadId);
    const s = Object.assign({ id: uuid(), unidadId, fecha: now, diaId: diaOperativoId(now, S.config) }, extra || {});
    S.salidas.push(s); u.postPendiente = true; u.diasDetenido = 0; return s;
  }

  // ---------------------------------------------------------- indicadores
  function indicadores(S, f) {
    const filtro = f || {};
    const enRango = (diaId) => (!filtro.desde || diaId >= filtro.desde) && (!filtro.hasta || diaId <= filtro.hasta) && (!filtro.mes || diaId.startsWith(filtro.mes));
    const turnos = Object.values(S.turnos).filter((t) => t.cerrado && enRango(t.diaOperativoId));
    let programadas = 0, realizadas = 0;
    for (const t of turnos) for (const uid of t.programadas) {
      if (filtro.unidadId && uid !== filtro.unidadId) continue;
      programadas++; if (rondaCuenta(S, uid, t.id)) realizadas++;
    }
    const diaDe = (i) => (S.turnos[i.turnoId] ? S.turnos[i.turnoId].diaOperativoId : diaOperativoId(i.horaInicio || i.fecha, S.config));
    const insp = S.inspecciones.filter((i) => (!filtro.unidadId || i.unidadId === filtro.unidadId) && enRango(diaDe(i)));
    const iniciadas = insp.filter((i) => i.estado !== 'NO_REALIZADA');
    const completas = iniciadas.filter((i) => i.estado === 'CERRADA' && i.firmaInspector && i.firmaVerificador);
    const rondas = completas.filter(esRonda);
    const anomalias = rondas.reduce((a, i) => a + Object.values(i.respuestas).filter((r) => r.valor === 'R' || r.valor === 'M').length, 0);
    const tiempos = rondas.filter((i) => i.horaInicio && i.horaFin).map((i) => (i.horaFin - i.horaInicio) / MIN);
    const fallas = S.fallasManual.filter((x) => (!filtro.unidadId || x.unidadId === filtro.unidadId) && enRango(x.diaId)).length;
    const revisadas = S.fichas.filter((x) => typeof x.concordancia === 'boolean' && (!filtro.unidadId || x.unidadId === filtro.unidadId) && enRango(diaOperativoId(x.fechaIngreso, S.config)));
    const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
    return {
      cumplimiento: pct(realizadas, programadas), programadas, realizadas,
      completos: pct(completas.length, iniciadas.length), iniciadas: iniciadas.length, completas: completas.length,
      tiempoRonda: tiempos.length ? Math.round((tiempos.reduce((a, b) => a + b, 0) / tiempos.length) * 10) / 10 : null,
      anomalias, fallasEmergencia: fallas, fallasSorpresivas: S.fallasSorpresivas.filter((x) => (!filtro.unidadId || x.unidadId === filtro.unidadId) && enRango(x.diaId)).length,
      concordancia: pct(revisadas.filter((x) => x.concordancia).length, revisadas.length), revisadas: revisadas.length,
    };
  }

  return {
    TZ, MIN, HORA, DIA_MS, DEFAULT_CONFIG, SEMAFORO_TXT, SEV,
    parts, zonedToUtc, fechaId, addDays, weekday, fmtHora, fmtFecha, fmtFechaHora,
    diaBounds, turnoInfo, turnoAt, diaOperativoId, nextTurnoId, prevTurnoId,
    masSevero, aplicarDesacuerdo, calcularSemaforo, puedeCerrar,
    esRonda, inspeccionesUnidad, ultimaRonda, rondaCuenta, turnoParaRonda, fichasAbiertas, estadoUnidad, pendienteUnidad,
    reiteraciones, uuid, emptyState, alerta, getRacha, aplicarRacha, rollover, abrirTurno, cerrarTurno, cerrarDia,
    revisarReloj, confirmarHora, cerrarInspeccion, cambiarEstadoFicha, registrarSalida, indicadores, rotables, unidadesProgramables,
  };
});
