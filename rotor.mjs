import {wheelOrder} from './motor106.mjs';

const FORMAT = 'ruletero-observador-rotor-2';
const METHOD = 'arranque_por_numero';
const POCKETS = new Set(wheelOrder.US);
const eventTypes = new Set(['reposo_referencia', 'cruce_00', 'lanzamiento', 'caida', 'resultado']);
const validUtc = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
const eventTime = (events, type) => events.find(event => event.type === type)?.utc ?? null;

function sanitizeSpin(spin) {
  if (spin?.metodo !== METHOD || !Number.isSafeInteger(spin.giro) || spin.giro < 1 ||
      !POCKETS.has(spin.prev) || !POCKETS.has(spin.result) || typeof spin.maquina !== 'string' || !spin.maquina.trim() ||
      !Array.isArray(spin.eventos) || spin.eventos.length < 2) {
    throw Error('Giro del Observador incompleto o inválido');
  }
  let previous = -Infinity;
  const events = spin.eventos.map(event => {
    if (!eventTypes.has(event?.type) || !validUtc(event.utc) || Date.parse(event.utc) < previous) {
      throw Error('Marcas del Observador fuera de orden o inválidas');
    }
    previous = Date.parse(event.utc);
    return {
      type: event.type, utc: event.utc,
      ...(typeof event.origen === 'string' ? {origen: event.origen} : {}),
      ...(POCKETS.has(event.bolsillo) ? {bolsillo: event.bolsillo} : {}),
    };
  });
  const start = events[0];
  const finish = events.at(-1);
  const phases = events.filter(event => event.type !== 'cruce_00').map(event => event.type).join(' ');
  if (start.type !== 'reposo_referencia' || finish.type !== 'resultado' || finish.bolsillo !== spin.result ||
      !/^reposo_referencia( lanzamiento)?( caida)? resultado$/.test(phases)) {
    throw Error('La referencia inicial o el resultado del Observador no coincide con sus marcas');
  }
  return {
    giro: spin.giro,
    metodo: METHOD,
    observacion: Number.isSafeInteger(spin.observacion) && spin.observacion > 0 ? spin.observacion : 1,
    maquina: spin.maquina.trim(),
    prev: spin.prev,
    result: spin.result,
    startPocket: POCKETS.has(spin.startPocket) ? spin.startPocket : null,
    startPocketEstimado: typeof spin.startPocketEstimado === 'boolean' ? spin.startPocketEstimado : null,
    launchPocket: POCKETS.has(spin.launchPocket) ? spin.launchPocket : null,
    direction: typeof spin.direction === 'string' ? spin.direction : null,
    eventos: events,
  };
}

export function observerBatches(raw) {
  if (raw?.formato !== FORMAT || raw.rueda?.tipo !== 'americana' || !Array.isArray(raw.rueda.orden_fisico) ||
      raw.rueda.orden_fisico.join(',') !== wheelOrder.US.join(',') || !Array.isArray(raw.giros)) {
    throw Error('Selecciona un JSON del Observador Rotor v2 con rueda americana');
  }
  const batches = [];
  let batch = null;
  let previous = null;
  for (const item of raw.giros) {
    if (item?.metodo !== METHOD) continue;
    const spin = sanitizeSpin(item);
    const referenceTime = spin.eventos[0].utc;
    if (!previous || previous.maquina !== spin.maquina || previous.observacion !== spin.observacion ||
        previous.giro + 1 !== spin.giro || previous.result !== spin.prev || previous.eventos.at(-1).utc !== referenceTime) {
      batch = {mode:'US', machine:spin.maquina, observation:spin.observacion, hist:[spin.prev],
        spinTimes:[referenceTime], rotorMeasurements:[null], startedAt:referenceTime, source:FORMAT};
      batches.push(batch);
    }
    batch.hist.push(spin.result);
    batch.spinTimes.push(spin.eventos.at(-1).utc);
    batch.rotorMeasurements.push(spin);
    previous = spin;
  }
  if (!batches.length) throw Error('El Observador no tiene giros terminados para cargar');
  return batches;
}

export function restoreRotorRecords(records, hist, mode) {
  return hist.map((actual, i) => {
    const raw = records?.[i];
    if (raw == null) return null;
    const spin = sanitizeSpin(raw);
    if (mode !== 'US' || spin.prev !== hist[i-1] || spin.result !== actual) {
      throw Error('La medición del rotor no corresponde al giro '+(i+1));
    }
    return spin;
  });
}

function intervalMs(start, end) {
  if (!validUtc(start) || !validUtc(end)) return null;
  const difference = Date.parse(end) - Date.parse(start);
  return difference >= 0 ? difference : null;
}
export const timeBetweenEntries = (times, index) => intervalMs(times[index-1], times[index]);

export function describeRotor(spin) {
  if (!spin) return null;
  const {eventos} = spin;
  const launch = eventTime(eventos, 'lanzamiento');
  const landing = eventTime(eventos, 'caida');
  const crossings = eventos.filter(event => event.type === 'cruce_00');
  const intervals = [];
  for (let i = 1; i < crossings.length; i++) {
    const start = crossings[i-1].utc;
    const end = crossings[i].utc;
    const ms = intervalMs(start, end);
    let phase = 'sin_fase';
    if (launch && Date.parse(end) <= Date.parse(launch)) phase = 'antes_lanzamiento';
    else if (landing && Date.parse(start) >= Date.parse(landing)) phase = 'despues_embolsillada';
    else if (launch && landing && Date.parse(start) >= Date.parse(launch) && Date.parse(end) <= Date.parse(landing)) phase = 'con_bola';
    intervals.push({desdeUtc:start, hastaUtc:end, periodoMs:ms,
      rpmAparente:ms > 0 ? Number((60000/ms).toFixed(3)) : null, fase:phase});
  }
  return {
    fuente: FORMAT,
    metodoRpm: 'Una vuelta por intervalo entre cruces del 00; si se omitió un cruce, la RPM aparente queda subestimada.',
    lanzamientoUtc: launch,
    embolsilladoUtc: landing,
    tiempoBolaMs: intervalMs(launch, landing),
    cruces00: crossings.length,
    intervalos: intervals,
    desplazamientoDirigido: (wheelOrder.US.indexOf(spin.result)-wheelOrder.US.indexOf(spin.prev)+wheelOrder.US.length)%wheelOrder.US.length,
    registro:spin,
  };
}
