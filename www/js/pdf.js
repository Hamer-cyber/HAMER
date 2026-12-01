/*
 * Generación de PDF sin conexión (pdf-lib): ficha de taller, inspección,
 * códigos QR (≥ 6 × 6 cm), cartilla plastificada y reportes.
 */
(function () {
  'use strict';
  const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
  const L = window.Logic;
  const EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
  const MAPA = { '★': '*', '✓': 'OK', '✕': 'X', '≤': '<=', '≥': '>=', '≈': '~', '−': '-', '→': '->', '←': '<-', '☀': '', '☾': '', '⏱': '', '🔥': '', '🏅': '' };
  function limpio(s) {
    let o = '';
    for (const ch of String(s == null ? '' : s)) {
      if (MAPA[ch] !== undefined) { o += MAPA[ch]; continue; }
      const c = ch.codePointAt(0);
      if ((c >= 32 && c <= 126) || (c >= 160 && c <= 255) || EXTRA.includes(ch)) o += ch;
      else if (ch === '\n') o += ' ';
    }
    return o;
  }
  const COL = { VERDE: rgb(0.18, 0.49, 0.2), AMARILLO: rgb(0.976, 0.659, 0.145), ROJO: rgb(0.776, 0.157, 0.157), GRIS: rgb(0.38, 0.38, 0.38) };
  const NEGRO = rgb(0, 0, 0), GRIS2 = rgb(0.35, 0.35, 0.35), MARCA = rgb(0.718, 0.11, 0.11);
  function b64ToBytes(dataUrl) { const b = atob(dataUrl.split(',')[1]); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }

  class W {
    static async crear(titulo) {
      const doc = await PDFDocument.create(); doc.setTitle(limpio(titulo)); doc.setCreator('CheckCarro Bomberos'); doc.setProducer('CheckCarro Bomberos');
      const w = new W(); w.doc = doc; w.font = await doc.embedFont(StandardFonts.Helvetica); w.bold = await doc.embedFont(StandardFonts.HelveticaBold);
      w.titulo = limpio(titulo); w.paginas = 0; w.nueva(); return w;
    }
    nueva() {
      this.page = this.doc.addPage([595.28, 841.89]); this.paginas++; this.y = 800;
      this.page.drawRectangle({ x: 0, y: 815, width: 595.28, height: 27, color: MARCA });
      this.page.drawText('CheckCarro Bomberos · ' + this.titulo, { x: 40, y: 823, size: 10, font: this.bold, color: rgb(1, 1, 1) });
      this.page.drawText(limpio(`Generado ${L.fmtFechaHora(Date.now())} · pág. ${this.paginas}`), { x: 40, y: 20, size: 8, font: this.font, color: GRIS2 });
    }
    asegurar(h) { if (this.y - h < 45) this.nueva(); }
    wrap(t, size, font, ancho) {
      const pal = limpio(t).split(' '); const lineas = []; let l = '';
      for (const p of pal) { const prueba = l ? l + ' ' + p : p; if (font.widthOfTextAtSize(prueba, size) > ancho && l) { lineas.push(l); l = p; } else l = prueba; }
      if (l) lineas.push(l); return lineas.length ? lineas : [''];
    }
    texto(t, o) {
      const op = Object.assign({ size: 10, bold: false, x: 40, ancho: 515, color: NEGRO, gap: 3 }, o || {});
      const f = op.bold ? this.bold : this.font;
      for (const ln of this.wrap(t, op.size, f, op.ancho)) { this.asegurar(op.size + op.gap); this.page.drawText(ln, { x: op.x, y: this.y - op.size, size: op.size, font: f, color: op.color }); this.y -= op.size + op.gap; }
    }
    h1(t) { this.y -= 4; this.texto(t, { size: 16, bold: true, gap: 6 }); }
    h2(t) { this.y -= 6; this.asegurar(30); this.texto(t, { size: 12, bold: true, gap: 5, color: MARCA }); }
    kv(pares) {
      const cols = 2, ancho = 515 / cols;
      for (let i = 0; i < pares.length; i += cols) {
        this.asegurar(26); let alto = 0;
        for (let k = 0; k < cols && i + k < pares.length; k++) {
          const [lab, val] = pares[i + k]; const x = 40 + k * ancho;
          this.page.drawText(limpio(lab), { x, y: this.y - 8, size: 7.5, font: this.font, color: GRIS2 });
          const ls = this.wrap(val, 10, this.bold, ancho - 8);
          ls.forEach((ln, j) => this.page.drawText(ln, { x, y: this.y - 20 - j * 12, size: 10, font: this.bold }));
          alto = Math.max(alto, 14 + ls.length * 12);
        }
        this.y -= alto + 4;
      }
    }
    banda(color, t) {
      this.asegurar(40); this.page.drawRectangle({ x: 40, y: this.y - 34, width: 515, height: 34, color: COL[color] || COL.GRIS });
      this.page.drawText(limpio(t), { x: 52, y: this.y - 23, size: 15, font: this.bold, color: color === 'AMARILLO' ? NEGRO : rgb(1, 1, 1) }); this.y -= 42;
    }
    linea() { this.asegurar(8); this.page.drawLine({ start: { x: 40, y: this.y - 3 }, end: { x: 555, y: this.y - 3 }, thickness: 0.5, color: GRIS2 }); this.y -= 8; }
    async imagen(dataUrl, w, h, x) {
      if (!dataUrl) return;
      try {
        const img = dataUrl.startsWith('data:image/png') ? await this.doc.embedPng(b64ToBytes(dataUrl)) : await this.doc.embedJpg(b64ToBytes(dataUrl));
        const k = Math.min(w / img.width, h / img.height); this.asegurar(img.height * k + 6);
        this.page.drawImage(img, { x: x || 40, y: this.y - img.height * k, width: img.width * k, height: img.height * k });
        return img.height * k;
      } catch (e) { return 0; }
    }
    async guardar() { return this.doc.saveAsBase64({ dataUri: true }); }
  }

  const VAL = { B: 'Bueno', R: 'Regular', M: 'Malo' };
  const MOM = { RONDA: 'Ronda de inicio de turno', REFORZADA: 'Reinspección reforzada', EMERGENCIA: 'Checklist de emergencia', POST: 'Post-emergencia' };

  async function firmas(w, insp, getBlob, etiquetas) {
    w.h2('Firmas'); w.asegurar(90); const y0 = w.y;
    const f1 = await getBlob(insp.firmaInspector), f2 = await getBlob(insp.firmaVerificador);
    let h1 = 0, h2 = 0;
    if (f1) { h1 = await w.imagen(f1, 220, 70, 40); w.y = y0; }
    if (f2) { h2 = await w.imagen(f2, 220, 70, 310); }
    w.y = y0 - Math.max(h1, h2, 20) - 4;
    w.page.drawText(limpio(etiquetas[0]), { x: 40, y: w.y - 10, size: 9, font: w.font }); w.page.drawText(limpio(etiquetas[1]), { x: 310, y: w.y - 10, size: 9, font: w.font }); w.y -= 18;
  }

  async function fichaTaller(ctx, ficha) {
    const { S, getBlob, nombre } = ctx; const u = S.unidades.find((x) => x.id === ficha.unidadId);
    const insp = S.inspecciones.find((x) => x.id === ficha.inspeccionId) || {}; const T = S.turnos[insp.turnoId] || {};
    const w = await W.crear(`Ficha de ingreso al taller ${u.numero}`);
    w.h1('Ficha de ingreso al taller');
    w.banda(ficha.criticidad === 'ROJO' ? 'ROJO' : 'AMARILLO', ficha.criticidad === 'ROJO' ? 'X INHABILITADO · derivado a evaluación técnica' : '! OBSERVADO · ficha a pedido');
    w.kv([['Compañía', `${u.compania}ª`], ['N.º de unidad', u.numero], ['Patente', u.patente], ['Tipo', ctx.tipos[u.tipo]],
      ['Fecha y hora', L.fmtFechaHora(insp.horaFin || ficha.fechaIngreso)], ['Turno', T.tipo === 'NOCHE' ? 'Noche' : 'Día'], ['Km', String(insp.kmSalida || insp.kmRetorno || '—')], ['Momento', MOM[insp.momento] || '—'],
      ['Inspector', nombre(insp.inspectorId)], ['Verificador', nombre(insp.verificadorId)], ['Estado de la ficha', ficha.estado], ['Ingreso', L.fmtFechaHora(ficha.fechaIngreso)]]);
    w.h2('Hallazgos (Regular o Malo)');
    for (const h of ficha.hallazgos) {
      w.texto(`${h.critico ? '* ' : ''}${h.texto} — ${VAL[h.valor]} · ${h.zona || ''}${h.critico ? ' · CRÍTICO' : ''}`, { bold: true });
      if (h.observacion) w.texto('Observación: ' + h.observacion, { x: 52, ancho: 500 });
      if (h.fotoKey) { const d = await getBlob(h.fotoKey); if (d) { const hh = await w.imagen(d, 200, 150, 52); w.y -= (hh || 0) + 6; } }
    }
    w.h2('Reiteraciones del mismo ítem en los últimos 30 días');
    const rei = L.reiteraciones(S, u.id, Date.now());
    if (!rei.en30.length) w.texto('Sin reiteraciones.');
    for (const r of rei.en30) { const it = (ctx.items || []).find((x) => x.id === r.itemId); w.texto(`${it ? it.texto : r.itemId}: ${r.n} veces en Regular o Malo${rei.consecutivas.includes(r.itemId) ? ' (crítico, dos inspecciones seguidas)' : ''}`); }
    w.h2('Decisión del capitán');
    w.texto(insp.decisionCapitan ? `${insp.decisionCapitan} por ${nombre(insp.autorizadoPorId || insp.decisionPorId)}${insp.motivoSalidaForzada ? ' · Motivo: ' + insp.motivoSalidaForzada : ''}` : 'Pendiente');
    w.h2('Seguimiento');
    w.kv([['Diagnóstico', ficha.diagnostico || '—'], ['Fecha de diagnóstico', ficha.fechaDiagnostico ? L.fmtFechaHora(ficha.fechaDiagnostico) : '—'], ['Liberación', ficha.fechaLiberacion ? L.fmtFechaHora(ficha.fechaLiberacion) : '—'], ['Estado', 'Pendiente -> En taller -> Reparado -> Liberado tras reinspección']]);
    w.texto('Este documento sirve de respaldo para iniciar las 3 cotizaciones que exige la Ley de Transparencia.', { size: 9, color: GRIS2 });
    if (insp.firmaInspector) await firmas(w, insp, getBlob, [`Inspector: ${nombre(insp.inspectorId)}`, `Verificador: ${nombre(insp.verificadorId)}`]);
    return w.guardar();
  }

  async function inspeccion(ctx, insp, items) {
    const { S, getBlob, nombre } = ctx; const u = S.unidades.find((x) => x.id === insp.unidadId); const T = S.turnos[insp.turnoId] || {};
    const w = await W.crear(`${MOM[insp.momento]} ${u.numero}`);
    w.h1(`${MOM[insp.momento]} · ${u.numero}`);
    const t = L.SEMAFORO_TXT[insp.estadoSemaforo || 'GRIS'];
    w.banda(insp.estadoSemaforo || 'GRIS', `${t.simbolo} ${t.titulo} · ${t.detalle}`);
    const emerg = insp.momento === 'EMERGENCIA' || insp.momento === 'POST';
    w.kv([['Compañía', `${u.compania}ª`], ['N.º de unidad', u.numero], ['Fecha', L.fmtFecha(insp.horaInicio || insp.fecha)], ['Patente', u.patente],
      ['Clave / N.º de parte', insp.clave || '—'], [emerg ? 'Conductor o maquinista' : 'Inspector', nombre(insp.inspectorId)], ['Dotación (N.º)', String(insp.dotacion || '—')], ['Turno', T.tipo === 'NOCHE' ? 'Noche' : 'Día'],
      ['Km salida', String(insp.kmSalida || '—')], ['Hora salida / inicio', insp.horaInicio ? L.fmtHora(insp.horaInicio) : '—'], ['Km retorno', String(insp.kmRetorno || '—')], ['Hora retorno / cierre', insp.horaFin ? L.fmtHora(insp.horaFin) : '—']]);
    const marcas = [insp.transcritaDeCartilla && 'Transcrita de cartilla', insp.horaInconsistente && 'Hora inconsistente', insp.salidaForzada && 'Salida forzada'].filter(Boolean);
    if (marcas.length) w.texto('Marcas: ' + marcas.join(' · '), { bold: true });
    let grupo = null;
    for (const it of items) {
      const g = it.zona ? `Zona ${it.zona}` : it.seccion; if (g !== grupo) { grupo = g; w.h2(g + (insp.secciones && insp.secciones[g] ? ` · ${L.fmtHora(insp.secciones[g])}` : '')); }
      const r = insp.respuestas[it.id] || {};
      w.asegurar(14); const y = w.y;
      w.texto(`${it.critico ? '* ' : ''}${it.texto}`, { ancho: 400 });
      w.page.drawText(limpio(VAL[r.valor] || '—'), { x: 470, y: y - 10, size: 10, font: w.bold, color: r.valor === 'M' ? COL.ROJO : r.valor === 'R' ? rgb(0.6, 0.4, 0) : COL.VERDE });
      if (r.desacuerdo) w.texto('Desacuerdo lector/verificador: decide el capitán', { x: 52, size: 8, color: GRIS2 });
      if (r.observacion) w.texto('Obs.: ' + r.observacion, { x: 52, size: 9, color: GRIS2 });
    }
    w.h2('Cierre');
    w.kv([['Estado de la unidad', t.titulo], ['Responsable de revisión y V°B°', nombre(insp.responsableRevisionId || insp.autorizadoPorId)], ['Decisión del capitán', insp.decisionCapitan || '—'], ['Observaciones', insp.observaciones || '—']]);
    await firmas(w, insp, getBlob, [`${emerg ? 'Maquinista/conductor' : 'Inspector'}: ${nombre(insp.inspectorId)}`, `${emerg ? 'Oficial a cargo' : 'Verificador'}: ${nombre(insp.verificadorId)}`]);
    return w.guardar();
  }

  function dibujarQR(page, texto, x, y, lado) {
    const q = new window.QRCodeLib.QRCode(-1, window.QRCodeLib.ECL.M); q.addData(texto); q.make();
    const n = q.getModuleCount(); const m = lado / (n + 8);
    page.drawRectangle({ x, y, width: lado, height: lado, color: rgb(1, 1, 1) });
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) page.drawRectangle({ x: x + (c + 4) * m, y: y + lado - (r + 5) * m, width: m + 0.2, height: m + 0.2, color: NEGRO });
  }
  async function codigosQR(ctx, unidades) {
    const w = await W.crear('Códigos QR de la flota');
    const lado = 7 * 28.3465; // 7 cm (mínimo 6 cm)
    let i = 0;
    for (const u of unidades) {
      if (i && i % 4 === 0) w.nueva();
      const col = i % 2, fila = Math.floor((i % 4) / 2);
      const x = 60 + col * 260, y = 790 - (fila + 1) * 360 + 80;
      w.page.drawRectangle({ x: x - 10, y: y - 60, width: lado + 20, height: lado + 100, borderColor: GRIS2, borderWidth: 0.5, borderDashArray: [4, 3] });
      dibujarQR(w.page, u.codigoQR, x, y, lado);
      w.page.drawText(limpio(`${u.numero} · ${u.patente}`), { x, y: y - 22, size: 16, font: w.bold });
      w.page.drawText(limpio(`${ctx.tipos[u.tipo]} · ${u.compania}ª Compañía`), { x, y: y - 40, size: 10, font: w.font });
      w.page.drawText('Imprimir a 7 x 7 cm con lámina antirreflejo', { x, y: y + lado + 8, size: 8, font: w.font, color: GRIS2 });
      i++;
    }
    return w.guardar();
  }

  async function cartilla(ctx, tipos) {
    const w = await W.crear('Cartilla plastificada de respaldo'); let primero = true;
    for (const tipo of tipos) {
      if (!primero) w.nueva(); primero = false;
      w.h1(`Cartilla de ronda · ${ctx.tipos[tipo]}`);
      w.texto('Úsala solo si falla el teléfono. Marca B, R o M. Después transcríbela en la app (queda marcada "transcrita"). * = ítem crítico. Registra lo que ves: cada hallazgo ayuda a prevenir.', { size: 9, color: GRIS2 });
      w.kv([['Unidad / patente', '______________'], ['Fecha y hora', '______________'], ['Inspector', '______________'], ['Verificador', '______________']]);
      const items = ctx.pauta(tipo, 'RONDA'); let zona = null;
      for (const it of items) {
        if (it.zona !== zona) { zona = it.zona; const z = ctx.zonas.find((x) => x.id === zona); w.h2(`${z.id} ${z.nombre} (${String(z.minutos).replace('.', ',')} min)`); }
        w.asegurar(40); const y = w.y;
        ['B', 'R', 'M'].forEach((k, j) => { w.page.drawRectangle({ x: 470 + j * 28, y: y - 16, width: 20, height: 16, borderColor: NEGRO, borderWidth: 1 }); w.page.drawText(k, { x: 476 + j * 28, y: y - 12, size: 9, font: w.bold }); });
        w.texto(`${it.orden}. ${it.critico ? '* ' : ''}${it.texto}`, { bold: true, ancho: 420 });
        w.texto(`B: ${it.criterioBueno} | R: ${it.criterioRegular} | M: ${it.criterioMalo}`, { size: 7.5, ancho: 420, color: GRIS2 });
        w.y -= 3;
      }
      w.y -= 10; w.texto('Firma inspector: ____________________      Firma verificador: ____________________');
    }
    return w.guardar();
  }

  async function reporte(ctx, titulo, filtro, extra) {
    const { S } = ctx; const w = await W.crear(titulo); w.h1(titulo);
    const k = L.indicadores(S, filtro); const lb = S.meta.lineaBase;
    const pct = (v) => (v == null ? 's/d' : String(v).replace('.', ',') + ' %');
    w.h2('Indicadores');
    w.kv([['Cumplimiento de inspecciones (meta >= 90 %)', `${pct(k.cumplimiento)} (${k.realizadas}/${k.programadas})`], ['Checklists completos (meta >= 95 %)', `${pct(k.completos)} (${k.completas}/${k.iniciadas})`],
      ['Tiempo de ronda promedio (meta <= 5 min)', k.tiempoRonda == null ? 's/d' : `${String(k.tiempoRonda).replace('.', ',')} min`], ['Anomalías detectadas antes del despacho', String(k.anomalias)],
      ['Fallas durante emergencias (registro manual)', String(k.fallasEmergencia)], ['Concordancia del semáforo (meta >= 80 %)', `${pct(k.concordancia)} (${k.revisadas} revisadas)`],
      ['Fallas sorpresivas', String(k.fallasSorpresivas)], ['Línea base', lb ? `fijada ${L.fmtFecha(lb.fijadaEn)} · cumplimiento ${pct(lb.cumplimiento)}` : 'sin línea base']]);
    w.h2('Por carro');
    for (const u of S.unidades.filter((x) => !x.baja)) {
      const ku = L.indicadores(S, Object.assign({}, filtro, { unidadId: u.id })); const r = L.getRacha(S, 'CARRO', u.id); const rei = L.reiteraciones(S, u.id, Date.now());
      w.texto(`${u.numero} (${u.patente}): cumplimiento ${pct(ku.cumplimiento)} · anomalías ${ku.anomalias} · racha ${r.actual} días (récord ${r.record}) · reiteraciones ${rei.en30.length}`);
    }
    w.h2('Estado de la flota y fichas abiertas');
    for (const u of S.unidades.filter((x) => !x.baja)) { const e = L.estadoUnidad(S, u, Date.now()); w.texto(`${u.numero}: ${L.SEMAFORO_TXT[e.color].titulo} · ${e.motivo}`); }
    const fa = S.fichas.filter((f) => f.estado !== 'LIBERADO'); w.texto(`Fichas de taller abiertas: ${fa.length}`, { bold: true });
    w.h2('Rachas e insignias');
    const rc = L.getRacha(S, 'COMPANIA', S.config.compania); w.texto(`Compañía: ${rc.actual} días (récord ${rc.record})`);
    const ins = S.insignias.filter((i) => !i.privada && (!filtro.mes || L.fechaId(i.fecha).startsWith(filtro.mes)));
    if (!ins.length) w.texto('Sin hitos en el período.'); ins.forEach((i) => w.texto('- ' + i.texto));
    if (extra) { w.h2('Notas'); w.texto(extra); }
    return w.guardar();
  }

  window.PDFS = { fichaTaller, inspeccion, codigosQR, cartilla, reporte, limpio };
})();
