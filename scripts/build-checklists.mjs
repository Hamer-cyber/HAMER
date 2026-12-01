// Genera www/checklists.json a partir de las secciones 6 y 7 del documento de requisitos.
// Uso: node scripts/build-checklists.mjs
import { writeFileSync } from 'node:fs';

const ZONAS = [
  { id: 'Z1', nombre: 'Cabina', minutos: 1.5 },
  { id: 'Z2', nombre: 'Frontal y motor', minutos: 1 },
  { id: 'Z3', nombre: 'Lado izquierdo', minutos: 0.5 },
  { id: 'Z4', nombre: 'Trasera y bajo el carro', minutos: 0.5 },
  { id: 'Z5', nombre: 'Lado derecho', minutos: 0.5 },
  { id: 'Z6', nombre: 'Compartimentos', minutos: 1 },
];

const neum = (lado) => ({
  texto: `Neumáticos y ruedas, lado ${lado}`, critico: true,
  b: 'Sin cortes, presión correcta, tuercas completas',
  r: 'Desgaste irregular o presión baja a la vista',
  m: 'Corte, globo, banda bajo el testigo o tuerca faltante',
});

const COMUNES = {
  1: { zona: 'Z1', texto: 'Frenos de servicio y de estacionamiento', critico: true, b: 'Pedal firme; el freno de mano retiene', r: 'Pedal más largo o ruido leve', m: 'Pedal esponjoso o se va al fondo; el freno de mano no retiene' },
  2: { zona: 'Z1', texto: 'Dirección', critico: true, b: 'Sin juego; volante centrado', r: 'Juego leve o ruido al girar', m: 'Juego excesivo, volante duro o vibración fuerte' },
  3: { zona: 'Z1', texto: 'Balizas y sirena', critico: true, b: 'Todas encienden y la sirena suena', r: 'Falla una luz; la sirena opera', m: 'La sirena no suena o las balizas no encienden' },
  4: { zona: 'Z1', texto: 'Tablero y testigos', critico: false, b: 'Ningún testigo tras el arranque', r: 'Testigo ámbar', m: 'Testigo rojo (aceite, temperatura o frenos)' },
  5: { zona: 'Z1', texto: 'Combustible', critico: false, b: '3/4 o más', r: 'Entre 1/2 y 3/4', m: 'Menos de 1/2' },
  6: { zona: 'Z1', texto: 'Radio, canal y documentos', critico: false, b: 'Radio en el canal asignado y documentos a bordo', r: 'Falta un documento', m: 'La radio no transmite' },
  7: { zona: 'Z2', texto: 'Motor e inyección', critico: true, b: 'Arranca a la primera, sin humo ni ruido', r: 'Arranque lento o humo leve al partir', m: 'No arranca, humo negro o blanco persistente, o golpeteo metálico' },
  8: { zona: 'Z2', texto: 'Niveles y fugas (aceite, refrigerante, líquido de frenos y dirección)', critico: false, b: 'Niveles entre mínimo y máximo; piso seco', r: 'Cerca del mínimo o goteo leve', m: 'Bajo el mínimo o charco' },
  9: { zona: 'Z3', ...neum('izquierdo') },
  10: { zona: 'Z4', texto: 'Chasis y suspensión', critico: true, b: 'Sin fisuras ni piezas sueltas', r: 'Óxido superficial o perno suelto no estructural', m: 'Fisura, hoja de ballesta rota o pieza colgando' },
  11: { zona: 'Z4', texto: 'Luces exteriores y carrocería', critico: false, b: 'Todas las luces encienden; sin daños nuevos', r: 'Una luz quemada o daño menor', m: 'Sin luces de freno o daño que afecte la seguridad' },
  12: { zona: 'Z5', ...neum('derecho') },
};

const AIRE = { zona: 'Z1', texto: 'Presión de aire de frenos', critico: true, b: 'Manómetro en rango y alarma apagada', r: 'Tarda en cargar o baja con el carro detenido', m: 'Alarma de baja presión encendida' };

const PROPIOS = {
  CAMIONETA: {
    13: { zona: 'Z6', texto: 'Extintor y botiquín', critico: false, b: 'Extintor cargado y sellado; botiquín completo', r: 'Faltan insumos menores', m: 'Extintor descargado o ausente' },
    14: { zona: 'Z6', texto: 'EPP de la dotación y herramientas de fuerza', critico: false, b: 'Completos', r: 'Falta una pieza', m: 'Falta EPP para la dotación' },
    15: { zona: 'Z6', texto: 'Kit de rescate vehicular', critico: false, b: 'Completo y operativo', r: 'Falta un accesorio', m: 'Equipo principal ausente o dañado' },
  },
  CAMION_BOMBA: {
    13: AIRE,
    14: { zona: 'Z6', texto: 'Estanque de agua, bomba y válvulas', critico: false, b: 'Estanque lleno; la bomba levanta presión; las válvulas cierran', r: 'Estanque bajo 3/4 o goteo en una válvula', m: 'La bomba no levanta presión o hay fuga visible' },
    15: { zona: 'Z6', texto: 'ERA cargados, mangueras y pitones', critico: false, b: 'ERA sobre el mínimo; mangueras y pitones completos', r: 'Un ERA bajo el mínimo o falta un pitón', m: 'Sin ERA operativos o mangueras dañadas' },
  },
  CAMION_ALJIBE: {
    13: AIRE,
    14: { zona: 'Z6', texto: 'Estanque, válvulas y fugas', critico: false, b: 'Lleno, válvulas cerradas y sin fugas', r: 'Goteo en una válvula o estanque bajo 3/4', m: 'Fuga activa o válvula que no cierra' },
    15: { zona: 'Z6', texto: 'Bomba de trasvasije y mangueras de succión', critico: false, b: 'Opera; mangueras y adaptadores completos', r: 'Falta un adaptador o llave de unión', m: 'La bomba no opera o la manguera de succión está dañada' },
  },
};

// Orden de recorrido. En bomba y aljibe el ítem 13 va justo después del 1.
const ORDEN = {
  CAMIONETA: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  CAMION_BOMBA: [1, 13, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15],
  CAMION_ALJIBE: [1, 13, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15],
};

// Relación entre ítems de emergencia/post e ítems de la ronda (para "falla sorpresiva").
const REL = {
  'Frenos y dirección operativos': [1, 2],
  'Balizas y sirena operativas': [3],
  'Combustible suficiente': [5],
  'Combustible repuesto': [5],
  'Neumáticos y frenos sin daños': [1, 9, 12],
  'Presión de aire de frenos normal': [13],
  'Presión de aire y frenos normal': [1, 13],
  'Luces y balizas operativas': [3, 11],
  'Carrocería sin daños nuevos': [11],
  'Radio operativa y canal asignado': [6],
};

const SECCIONES = {
  CAMIONETA: {
    'Alistamiento y salida': ['★Frenos y dirección operativos', '★Balizas y sirena operativas', 'Combustible suficiente', 'Cinturones de la dotación', 'Radio operativa y canal asignado'],
    'Documentación y registro': ['Clave y dirección anotadas', 'Hora de salida registrada', 'Documentos del vehículo a bordo'],
    'En ruta': ['Uso de balizas y sirena', 'Comunicación con central', 'Ruta y acceso confirmados', 'Velocidad controlada', 'Equipos asegurados en cabina'],
    'Llegada y estacionamiento': ['Posicionamiento seguro', 'Freno de mano y cuñas', 'Conos y señalización', 'Luces de escena encendidas', 'Acceso despejado'],
    'Equipos': ['Extintor', 'Botiquín y camilla', 'EPP completo de la dotación', 'Focos portátiles', 'Herramientas de fuerza', 'Cuerdas y arnés', 'Material absorbente', 'Frazadas térmicas', 'Cable pasa corriente', 'Eslinga y grilletes', 'Kit de rescate vehicular'],
    'Control en escena': ['Evaluación de riesgos del lugar', 'Perímetro de seguridad', 'Radio portátil con batería', 'Comunicación con central', 'Registro de hora de llegada', 'Control de personal en escena', 'Entrega de mando', 'Registro de novedades', 'Cierre de emergencia'],
    'Reposición post-emergencia': ['Combustible repuesto', 'Material absorbente repuesto', 'Neumáticos y frenos sin daños', 'Agua potable repuesta', 'Carrocería sin daños nuevos', 'Frazadas y EPP completos', 'Herramientas y equipos completos', 'Novedades informadas al oficial', 'Equipos limpios y ordenados', 'Km y hora de retorno registrados', 'Luces y balizas operativas', 'Unidad lavada y ordenada', 'Radio y batería cargadas', 'Cabina y cinturones en orden', 'Botiquín repuesto'],
  },
  CAMION_BOMBA: {
    'Alistamiento y salida': ['★Frenos y dirección operativos', '★Balizas y sirena operativas', 'Combustible suficiente', 'Estanque de agua lleno', 'Presión de aire de frenos normal'],
    'Documentación y registro': ['Clave y dirección anotadas', 'Hora de salida registrada', 'Dotación completa a bordo'],
    'En ruta': ['Dotación con cinturón y EPP', 'Comunicación con central', 'Ruta e hidrante cercano', 'Velocidad controlada', 'Equipos asegurados'],
    'Llegada y estacionamiento': ['Posicionamiento seguro', 'Freno de mano y cuñas', 'Toma de fuerza (PTO) acoplada', 'Fuente de agua identificada', 'Zona de trabajo señalizada'],
    'Equipos': ['Bomba de agua en presión', 'Mangueras de 70 mm', 'Mangueras de 52 mm', 'Pitones / lanzas', 'Manguera de aspiración', 'Espumógeno disponible', 'ERA cargados', 'Escalas', 'Herramientas de fuerza e hidráulicas', 'Focos y generador', 'Botiquín y camilla'],
    'Control en escena': ['Evaluación de riesgos del lugar', 'Perímetro de seguridad', 'Comunicación con central', 'Control de personal en escena', 'Registro de hora de llegada', 'Presión y caudal controlados', 'Reabastecimiento de agua', 'Relevo de dotación', 'Registro de novedades'],
    'Reposición post-emergencia': ['Combustible repuesto', 'ERA recargados', 'Agua del estanque rellenada', 'Radios y baterías cargadas', 'Espumógeno repuesto', 'Escalas y herramientas completas', 'Bomba y válvulas purgadas y cerradas', 'Equipos limpios y descontaminados', 'Mangueras recogidas y lavadas', 'Carrocería sin daños nuevos', 'Pitones y llaves completos', 'Novedades informadas al oficial', 'Presión de aire y frenos normal', 'Km y hora de retorno registrados', 'Neumáticos y frenos sin daños'],
  },
  CAMION_ALJIBE: {
    'Alistamiento y salida': ['★Frenos y dirección operativos', '★Balizas y sirena operativas', 'Combustible suficiente', 'Estanque lleno', 'Válvulas cerradas'],
    'Documentación y registro': ['Clave y dirección anotadas', 'Hora de salida registrada', 'Conductor y ayudante a bordo'],
    'En ruta': ['Comunicación con central', 'Ruta y abastecimiento', 'Velocidad controlada', 'Estabilidad del estanque', 'Equipos asegurados'],
    'Llegada y estacionamiento': ['Posicionamiento seguro', 'Freno de mano y cuñas', 'Toma de fuerza (PTO) acoplada', 'Punto de descarga definido', 'Zona señalizada'],
    'Equipos': ['Estanque con agua suficiente', 'Válvula de descarga operativa', 'Bomba de trasvasije operativa', 'Mangueras de succión', 'Mangueras de 70 mm', 'Pitón / lanza', 'Adaptadores de hidrante', 'Llaves de unión', 'Focos portátiles', 'Extintor', 'Botiquín'],
    'Control en escena': ['Evaluación de riesgos del lugar', 'Perímetro de seguridad', 'Comunicación con central', 'Coordinación con carro bomba', 'Registro de hora de llegada', 'Control de nivel de agua', 'Ciclo de reabastecimiento', 'Control de personal en escena', 'Registro de novedades'],
    'Reposición post-emergencia': ['Combustible repuesto', 'Acoples y adaptadores completos', 'Estanque rellenado', 'Equipos limpios y ordenados', 'Válvulas cerradas', 'Carrocería sin daños nuevos', 'Fugas en estanque revisadas', 'Radios y baterías cargadas', 'Mangueras recogidas y lavadas', 'Novedades informadas al oficial', 'Bomba / PTO desacoplada', 'Km y hora de retorno registrados', 'Presión de aire y frenos normal', 'Origen del agua registrado', 'Neumáticos y frenos sin daños'],
  },
};

const TIPOS = { CAMIONETA: 'Camioneta', CAMION_BOMBA: 'Camión bomba', CAMION_ALJIBE: 'Camión aljibe' };
const items = [];

for (const tipo of Object.keys(TIPOS)) {
  ORDEN[tipo].forEach((n, idx) => {
    const d = n <= 12 ? COMUNES[n] : PROPIOS[tipo][n];
    items.push({
      id: `${tipo}-RONDA-${n}`, tipoCarro: tipo, momento: 'RONDA', seccion: null,
      zona: d.zona, numero: n, texto: d.texto, critico: !!d.critico, orden: idx + 1,
      criterioBueno: d.b, criterioRegular: d.r, criterioMalo: d.m,
      fotoBienUri: `img/ref/${n}_bien.svg`, fotoMalUri: `img/ref/${n}_mal.svg`,
    });
  });
  let orden = 0;
  for (const [seccion, lista] of Object.entries(SECCIONES[tipo])) {
    const momento = seccion === 'Reposición post-emergencia' ? 'POST' : 'EMERGENCIA';
    lista.forEach((raw, i) => {
      const critico = raw.startsWith('★');
      const texto = raw.replace('★', '');
      orden++;
      items.push({
        id: `${tipo}-${momento}-${orden}`, tipoCarro: tipo, momento, seccion, zona: null,
        texto, critico, orden, relRonda: REL[texto] || [],
        criterioBueno: 'Operativo / completo', criterioRegular: 'Con observación', criterioMalo: 'No operativo / falta',
      });
    });
  }
}

const out = { version: 1, norma: 'NFPA 1910 (2024)', tipos: TIPOS, zonas: ZONAS, items };
writeFileSync(new URL('../www/checklists.json', import.meta.url), JSON.stringify(out, null, 1));
const c = (t, m) => items.filter((i) => i.tipoCarro === t && i.momento === m).length;
for (const t of Object.keys(TIPOS)) console.log(t, 'ronda', c(t, 'RONDA'), 'emergencia', c(t, 'EMERGENCIA'), 'post', c(t, 'POST'));
