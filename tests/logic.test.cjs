// Pruebas unitarias: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../www/js/logic.js');
const CH = require('../www/checklists.json');

const H = L.HORA, MIN = L.MIN;
const at = (y, m, d, h, mi = 0) => L.zonedToUtc(y, m, d, h, mi);
const ronda = (tipo) => CH.items.filter((i) => i.tipoCarro === tipo && i.momento === 'RONDA').sort((a, b) => a.orden - b.orden);

function estado() {
  const S = L.emptyState();
  S.unidades.push({ id: 'u1', compania: '4', numero: 'B-4', patente: 'ABCD12', tipo: 'CAMION_BOMBA', activo: true, diasDetenido: 0 });
  S.unidades.push({ id: 'u2', compania: '4', numero: 'Z-4', patente: 'EFGH34', tipo: 'CAMIONETA', activo: true, diasDetenido: 0 });
  ['Ana', 'Beto', 'Caro'].forEach((n, i) => S.usuarios.push({ id: 'v' + i, nombre: n, rol: i % 2 ? 'CUARTELERO' : 'MAQUINISTA', activo: true, ordenRotacion: i }));
  return S;
}
function respuestas(tipo, cambios = {}) {
  const r = {}; for (const it of ronda(tipo)) r[it.id] = { valor: cambios[it.numero] || 'B', fotoKey: 'f', observacion: 'obs' }; return r;
}
function hacerRonda(S, unidadId, now, cambios, momento = 'RONDA') {
  const u = S.unidades.find((x) => x.id === unidadId);
  const insp = { id: L.uuid(), unidadId, turnoId: L.turnoParaRonda(S, unidadId, now), momento, estado: 'EN_CURSO', horaInicio: now - 5 * MIN, respuestas: respuestas(u.tipo, cambios), firmaInspector: 'a', firmaVerificador: 'b' };
  S.inspecciones.push(insp);
  return { insp, res: L.cerrarInspeccion(S, insp, ronda(u.tipo), now) };
}

// ------------------------------------------------------------------ pautas
test('cada tipo tiene 15 ítems de ronda, en las 6 zonas y en orden', () => {
  for (const t of ['CAMIONETA', 'CAMION_BOMBA', 'CAMION_ALJIBE']) {
    const r = ronda(t); assert.equal(r.length, 15);
    const zonas = r.map((i) => i.zona); assert.deepEqual([...zonas].sort(), zonas, 'zonas en orden');
    assert.equal(r[0].numero, 1);
  }
  assert.equal(ronda('CAMION_BOMBA')[1].numero, 13, 'presión de aire justo después del ítem 1');
});

// ---------------------------------------------------------------- semáforo
test('semáforo VERDE con todo en B', () => {
  const items = ronda('CAMIONETA'); const s = L.calcularSemaforo(items, respuestas('CAMIONETA'));
  assert.equal(s.estado, 'VERDE'); assert.ok(s.completo);
});
test('semáforo AMARILLO con un R', () => {
  assert.equal(L.calcularSemaforo(ronda('CAMIONETA'), respuestas('CAMIONETA', { 5: 'R' })).estado, 'AMARILLO');
});
test('semáforo AMARILLO con un NO crítico en M', () => {
  assert.equal(L.calcularSemaforo(ronda('CAMIONETA'), respuestas('CAMIONETA', { 4: 'M' })).estado, 'AMARILLO');
});
test('semáforo ROJO con un crítico ★ en M', () => {
  assert.equal(L.calcularSemaforo(ronda('CAMIONETA'), respuestas('CAMIONETA', { 1: 'M', 5: 'R' })).estado, 'ROJO');
  assert.equal(L.calcularSemaforo(ronda('CAMION_BOMBA'), respuestas('CAMION_BOMBA', { 13: 'M' })).estado, 'ROJO');
});
test('tres R en la misma zona: amarillo con prioridad alta', () => {
  const s = L.calcularSemaforo(ronda('CAMIONETA'), respuestas('CAMIONETA', { 4: 'R', 5: 'R', 6: 'R' }));
  assert.equal(s.estado, 'AMARILLO'); assert.ok(s.prioridadAlta);
  assert.ok(!L.calcularSemaforo(ronda('CAMIONETA'), respuestas('CAMIONETA', { 4: 'R', 9: 'R', 6: 'R' })).prioridadAlta);
});
test('no se puede cerrar con ítems sin calificar ni sin las dos firmas', () => {
  const r = respuestas('CAMIONETA'); delete r['CAMIONETA-RONDA-7'];
  const chk = L.puedeCerrar({ momento: 'RONDA', respuestas: r, firmaInspector: 'x' }, ronda('CAMIONETA'));
  assert.equal(chk.ok, false); assert.equal(chk.errores.length, 2);
});
test('M exige foto y observación', () => {
  const r = respuestas('CAMIONETA', { 4: 'M' }); r['CAMIONETA-RONDA-4'] = { valor: 'M' };
  const chk = L.puedeCerrar({ momento: 'RONDA', respuestas: r, firmaInspector: 'x', firmaVerificador: 'y' }, ronda('CAMIONETA'));
  assert.equal(chk.errores.length, 2);
});
test('regla de desacuerdo: se guarda la más severa', () => {
  assert.deepEqual(L.aplicarDesacuerdo('B', 'R').valor, 'R');
  assert.equal(L.aplicarDesacuerdo('M', 'R').valor, 'M');
  assert.equal(L.aplicarDesacuerdo('B', 'R').desacuerdo, true);
  assert.equal(L.aplicarDesacuerdo('B', 'B').desacuerdo, false);
});

// ------------------------------------------------------------ turnos y días
test('turno día y noche, y día operativo de 08:00 a 07:59', () => {
  assert.equal(L.turnoAt(at(2026, 12, 1, 8, 0)).id, '2026-12-01-D');
  assert.equal(L.turnoAt(at(2026, 12, 1, 19, 59)).id, '2026-12-01-D');
  assert.equal(L.turnoAt(at(2026, 12, 1, 20, 0)).id, '2026-12-01-N');
  assert.equal(L.turnoAt(at(2026, 12, 2, 7, 59)).id, '2026-12-01-N');
  assert.equal(L.diaOperativoId(at(2026, 12, 2, 3, 0)), '2026-12-01');
});
test('día operativo de 25 h (fin del horario de verano, abril)', () => {
  const b = L.diaBounds('2026-04-04'); assert.equal((b.fin - b.inicio) / H, 25);
});
test('día operativo de 23 h (inicio del horario de verano, septiembre)', () => {
  const b = L.diaBounds('2026-09-05'); assert.equal((b.fin - b.inicio) / H, 23);
});
test('día normal de 24 h', () => { const b = L.diaBounds('2026-12-01'); assert.equal((b.fin - b.inicio) / H, 24); });

// --------------------------------------------------------------- rollover
test('cambio de turno: rota el inspector y crea las rondas pendientes', () => {
  const S = estado(); L.rollover(S, at(2026, 12, 1, 9));
  const T1 = S.turnos['2026-12-01-D']; assert.deepEqual(T1.programadas, ['u1', 'u2']);
  L.rollover(S, at(2026, 12, 1, 20, 5));
  const T2 = S.turnos['2026-12-01-N']; assert.notEqual(T2.inspectorId, T1.inspectorId);
  assert.equal(T2.inspectorId, T1.verificadorId);
  assert.equal(L.pendienteUnidad(S, S.unidades[0], at(2026, 12, 1, 21)), 'Ronda pendiente');
});
test('rollover idempotente: procesar dos veces no duplica', () => {
  const S = estado(); L.rollover(S, at(2026, 12, 1, 9)); L.rollover(S, at(2026, 12, 2, 9));
  const n = S.inspecciones.length; const r = JSON.stringify(S.rachas);
  L.rollover(S, at(2026, 12, 2, 9)); L.rollover(S, at(2026, 12, 2, 9, 1));
  assert.equal(S.inspecciones.length, n); assert.equal(JSON.stringify(S.rachas), r);
});
test('ronda fuera de tolerancia queda NO_REALIZADA; dentro de 30 min cuenta', () => {
  const S = estado(); L.rollover(S, at(2026, 12, 1, 9));
  // u1: ronda cerrada a las 20:20 (tolerancia) cuenta para el turno Día
  L.rollover(S, at(2026, 12, 1, 20, 10));
  const { insp } = hacerRonda(S, 'u1', at(2026, 12, 1, 20, 20));
  assert.equal(insp.turnoId, '2026-12-01-D');
  L.rollover(S, at(2026, 12, 1, 20, 31));
  const nr = S.inspecciones.filter((i) => i.estado === 'NO_REALIZADA' && i.turnoId === '2026-12-01-D');
  assert.deepEqual(nr.map((i) => i.unidadId), ['u2']);
  // pasada la tolerancia, una ronda nueva ya es del turno Noche
  assert.equal(L.turnoParaRonda(S, 'u2', at(2026, 12, 1, 20, 45)), '2026-12-01-N');
});
test('puesta al día de 3 días con la app cerrada', () => {
  const S = estado(); L.rollover(S, at(2026, 12, 1, 9));
  const ev = L.rollover(S, at(2026, 12, 4, 9));
  assert.ok(S.turnos['2026-12-03-N']); assert.ok(S.turnos['2026-12-04-D']);
  assert.deepEqual(['2026-12-01', '2026-12-02', '2026-12-03'].map((d) => S.dias[d].estado), ['CERRADO', 'CERRADO', 'CERRADO']);
  assert.equal(S.inspecciones.filter((i) => i.estado === 'NO_REALIZADA').length, 12); // 6 turnos × 2 carros
  const cierres = ev.filter((e) => e.tipo === 'DIA_CERRADO').map((e) => e.diaId);
  assert.deepEqual(cierres, ['2026-12-01', '2026-12-02', '2026-12-03'], 'orden cronológico');
  assert.equal(L.getRacha(S, 'COMPANIA', '4').actual, 0);
});
test('hora del teléfono retrocedida: queda "hora inconsistente" y el día no suma', () => {
  const S = estado(); L.rollover(S, at(2026, 12, 1, 12));
  const ev = L.rollover(S, at(2026, 12, 1, 11, 0));
  assert.ok(ev.some((e) => e.tipo === 'HORA_INCONSISTENTE')); assert.ok(S.meta.horaInconsistente);
  const { insp } = hacerRonda(S, 'u1', at(2026, 12, 1, 11, 10));
  assert.ok(insp.horaInconsistente);
  // aunque el día cumpla, no suma (PAUSA) hasta confirmar la hora
  hacerRonda(S, 'u2', at(2026, 12, 1, 11, 20));
  L.rollover(S, at(2026, 12, 1, 21)); hacerRonda(S, 'u1', at(2026, 12, 1, 21, 5)); hacerRonda(S, 'u2', at(2026, 12, 1, 21, 10));
  L.rollover(S, at(2026, 12, 2, 8, 40));
  assert.equal(L.getRacha(S, 'COMPANIA', '4').actual, 0);
  L.confirmarHora(S, at(2026, 12, 2, 8, 41)); assert.equal(S.meta.horaInconsistente, false);
});
test('rollover en día de 25 h procesa 2 turnos y cierra el día una sola vez', () => {
  const S = estado(); L.rollover(S, at(2026, 4, 4, 9));
  const ev = L.rollover(S, at(2026, 4, 5, 8, 45));
  assert.equal(ev.filter((e) => e.tipo === 'DIA_CERRADO').length, 1);
  const T = S.turnos['2026-04-04-N']; assert.equal((T.fin - T.inicio) / H, 13);
});
test('rollover en día de 23 h', () => {
  const S = estado(); L.rollover(S, at(2026, 9, 5, 9));
  L.rollover(S, at(2026, 9, 6, 8, 45));
  const T = S.turnos['2026-09-05-N']; assert.equal((T.fin - T.inicio) / H, 11); assert.equal(S.dias['2026-09-05'].estado, 'CERRADO');
});

// ------------------------------------------------------------------ rachas
function diaCompleto(S, y, m, d, cambios) {
  L.rollover(S, at(y, m, d, 9)); hacerRonda(S, 'u1', at(y, m, d, 9, 10), cambios); hacerRonda(S, 'u2', at(y, m, d, 9, 20));
  L.rollover(S, at(y, m, d, 20, 5)); hacerRonda(S, 'u1', at(y, m, d, 20, 10), cambios); hacerRonda(S, 'u2', at(y, m, d, 20, 20));
}
test('racha CUMPLE suma 1 por día y llega al hito de 7 días con insignia', () => {
  const S = estado();
  for (let d = 1; d <= 7; d++) diaCompleto(S, 2026, 12, d);
  L.rollover(S, at(2026, 12, 8, 8, 40));
  const r = L.getRacha(S, 'COMPANIA', '4'); assert.equal(r.actual, 7); assert.equal(r.record, 7);
  assert.ok(S.insignias.some((i) => i.hito === 7));
  assert.equal(L.getRacha(S, 'CARRO', 'u1').actual, 7);
});
test('racha NO CUMPLE: vuelve a 0 y guarda el récord', () => {
  const S = estado(); diaCompleto(S, 2026, 12, 1); diaCompleto(S, 2026, 12, 2);
  L.rollover(S, at(2026, 12, 3, 9)); hacerRonda(S, 'u1', at(2026, 12, 3, 9, 10)); // u2 sin ronda
  L.rollover(S, at(2026, 12, 4, 8, 40));
  const r = L.getRacha(S, 'COMPANIA', '4'); assert.equal(r.actual, 0); assert.equal(r.record, 2); assert.equal(r.historial[0].valor, 2);
});
test('racha en PAUSA: el día feriado no suma ni corta', () => {
  const S = estado(); diaCompleto(S, 2026, 12, 1);
  S.pausas['2026-12-02'] = { motivo: 'Feriado', porId: 'cap' };
  L.rollover(S, at(2026, 12, 2, 9)); L.rollover(S, at(2026, 12, 3, 8, 40));
  const r = L.getRacha(S, 'COMPANIA', '4'); assert.equal(r.actual, 1); assert.equal(r.estado, 'PAUSA');
  diaCompleto(S, 2026, 12, 3); L.rollover(S, at(2026, 12, 4, 8, 40)); assert.equal(r.actual, 2);
});
test('racha con tolerancia: ronda cerrada 20 min después del fin del turno cuenta', () => {
  const S = estado(); L.rollover(S, at(2026, 12, 1, 9)); hacerRonda(S, 'u2', at(2026, 12, 1, 9, 20));
  L.rollover(S, at(2026, 12, 1, 20, 5)); hacerRonda(S, 'u1', at(2026, 12, 1, 20, 20)); // del turno Día
  hacerRonda(S, 'u1', at(2026, 12, 1, 20, 40)); hacerRonda(S, 'u2', at(2026, 12, 1, 21));
  L.rollover(S, at(2026, 12, 2, 8, 40));
  assert.equal(L.getRacha(S, 'COMPANIA', '4').actual, 1);
});
test('detectar hallazgos en la ronda NO corta la racha del carro; la falla sorpresiva sí', () => {
  const S = estado(); diaCompleto(S, 2026, 12, 1, { 5: 'R' }); L.rollover(S, at(2026, 12, 2, 8, 40));
  assert.equal(L.getRacha(S, 'CARRO', 'u1').actual, 1);
  diaCompleto(S, 2026, 12, 2);
  // emergencia: frenos en M cuando la última ronda los tenía en B
  L.registrarSalida(S, 'u1', at(2026, 12, 2, 22));
  const items = CH.items.filter((i) => i.tipoCarro === 'CAMION_BOMBA' && i.momento === 'EMERGENCIA');
  const resp = {}; items.forEach((i) => (resp[i.id] = { valor: 'B' })); resp[items[0].id] = { valor: 'M', observacion: 'pedal al fondo' };
  const em = { id: 'e1', unidadId: 'u1', turnoId: '2026-12-02-N', momento: 'EMERGENCIA', estado: 'EN_CURSO', horaInicio: at(2026, 12, 2, 22), respuestas: resp, firmaInspector: 'a', firmaVerificador: 'b' };
  S.inspecciones.push(em); const out = L.cerrarInspeccion(S, em, items, at(2026, 12, 2, 23));
  assert.equal(out.sorpresivas.length, 1);
  L.rollover(S, at(2026, 12, 3, 8, 40));
  assert.equal(L.getRacha(S, 'CARRO', 'u1').actual, 0); assert.equal(L.getRacha(S, 'CARRO', 'u2').actual, 2);
});

// ------------------------------------------------- bloqueo rojo y taller
test('un carro en rojo no vuelve a quedar APTO sin ficha liberada y reinspección reforzada', () => {
  const S = estado(); L.rollover(S, at(2026, 12, 1, 9));
  const { res } = hacerRonda(S, 'u1', at(2026, 12, 1, 9, 10), { 7: 'M' });
  assert.equal(res.semaforo.estado, 'ROJO'); assert.ok(res.ficha);
  const u = S.unidades[0];
  assert.equal(L.estadoUnidad(S, u, at(2026, 12, 1, 9, 20)).apto, false);
  // una ronda normal en verde no lo libera
  hacerRonda(S, 'u1', at(2026, 12, 1, 10));
  assert.equal(L.estadoUnidad(S, u, at(2026, 12, 1, 10, 5)).apto, false);
  L.cambiarEstadoFicha(S, res.ficha, 'EN_TALLER', at(2026, 12, 1, 11));
  L.cambiarEstadoFicha(S, res.ficha, 'REPARADO', at(2026, 12, 1, 15));
  assert.equal(L.estadoUnidad(S, u, at(2026, 12, 1, 15, 5)).apto, false);
  hacerRonda(S, 'u1', at(2026, 12, 1, 16), {}, 'REFORZADA');
  assert.equal(res.ficha.estado, 'LIBERADO');
  const e = L.estadoUnidad(S, u, at(2026, 12, 1, 16, 5)); assert.equal(e.color, 'VERDE'); assert.equal(e.apto, 'PENDIENTE');
});
test('post-emergencia pendiente deja el carro NO APTO y no se reinicia al cambiar de turno', () => {
  const S = estado(); L.rollover(S, at(2026, 12, 1, 9)); hacerRonda(S, 'u2', at(2026, 12, 1, 9, 10));
  L.registrarSalida(S, 'u2', at(2026, 12, 1, 12));
  L.rollover(S, at(2026, 12, 1, 21));
  assert.equal(L.estadoUnidad(S, S.unidades[1], at(2026, 12, 1, 21)).apto, false);
  assert.equal(L.pendienteUnidad(S, S.unidades[1], at(2026, 12, 1, 21)), 'Post-emergencia pendiente');
});
test('carro detenido 7 días pide reinspección reforzada', () => {
  const S = estado(); L.rollover(S, at(2026, 12, 1, 9)); L.rollover(S, at(2026, 12, 8, 9));
  assert.ok(S.unidades[0].requiereReforzada);
  assert.equal(L.pendienteUnidad(S, S.unidades[0], at(2026, 12, 8, 9)), 'Reinspección reforzada');
});
test('ítem ★ en R dos inspecciones seguidas marca reiteración', () => {
  const S = estado(); L.rollover(S, at(2026, 12, 1, 9));
  hacerRonda(S, 'u1', at(2026, 12, 1, 9, 10), { 1: 'R' });
  const { res } = hacerRonda(S, 'u1', at(2026, 12, 1, 10), { 1: 'R' });
  assert.deepEqual(res.reiteraciones.consecutivas, ['CAMION_BOMBA-RONDA-1']);
  assert.ok(res.reiteraciones.en30.some((x) => x.itemId === 'CAMION_BOMBA-RONDA-1'));
});
test('indicadores: cumplimiento y checklists completos', () => {
  const S = estado(); diaCompleto(S, 2026, 12, 1); L.rollover(S, at(2026, 12, 2, 9)); hacerRonda(S, 'u1', at(2026, 12, 2, 9, 10));
  L.rollover(S, at(2026, 12, 3, 8, 40));
  const k = L.indicadores(S, { mes: '2026-12' });
  assert.equal(k.programadas, 8); assert.equal(k.realizadas, 5); assert.equal(k.cumplimiento, 62.5); assert.equal(k.completos, 100);
});
