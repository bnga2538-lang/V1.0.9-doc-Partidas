const red = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
export const color = n => Number(n) === 0 ? 'green' : red.has(Number(n)) ? 'red' : 'black';
export const pockets=mode=>['0',...(mode==='US'?['00']:[]),...Array.from({length:36},(_,i)=>String(i+1))];
export const wheelOrder={
US:['0','28','9','26','30','11','7','20','32','17','5','22','34','15','3','24','36','13','1','00','27','10','25','29','12','8','19','31','18','6','21','33','16','4','23','35','14','2'],
EU:['0','32','15','19','4','21','2','25','17','34','6','27','13','36','11','30','8','23','10','5','24','16','33','1','20','14','31','9','22','18','29','7','28','12','35','3','26']
};
const family = 'Docena partida móvil';
export const DOZEN_THRESHOLD = 7;
export const DOZEN_OFFSETS = Object.freeze([10, 11, 12, 13, 14, 15, 31, 32, 33, 34, 35, 36]);
export const DOZEN_SCALE = Object.freeze([1, 1, 2, 3, 4, 6, 9, 14, 21, 31, 47]);
export const limits = Object.freeze({[family]: DOZEN_THRESHOLD});

export function replayDozens(hist, mode) {
  if (!Object.hasOwn(wheelOrder, mode) || !Array.isArray(hist)) {
    throw Error('Giros inválidos para la rueda seleccionada');
  }
  const wheel = wheelOrder[mode];
  if (hist.some(number => !wheel.includes(number))) {
    throw Error('Giros inválidos para la rueda seleccionada');
  }

  const sectors = new Map(wheel.map((number, index) => [
    number, DOZEN_OFFSETS.map(offset => wheel[(index + offset) % wheel.length]),
  ]));
  const lastSeen = new Map(wheel.map(number => [number, -1]));
  const rows = [];
  let step = 0;
  let net = 0;

  for (let i = 0; i <= hist.length; i++) {
    const reference = hist[i - 1];
    const nums = sectors.get(reference);
    if (step === 0 && nums?.every(number => i - 1 - lastSeen.get(number) >= DOZEN_THRESHOLD)) {
      step = 1;
    }

    const unit = step > 0 ? DOZEN_SCALE[step - 1] : 0;
    const bets = unit > 0
      ? [{family, id: family, k: 12, reference, nums, unit, exposure: 12 * unit, step}]
      : [];
    const closed = [];
    if (i === hist.length) return {bets, closed, net, rows};

    const actual = hist[i];
    let delta = 0;
    if (unit > 0) {
      const hit = nums.includes(actual);
      delta = hit ? 24 * unit : -12 * unit;
      if (hit || step === DOZEN_SCALE.length) {
        closed.push({id: family, family, outcome: hit ? 'Acierto' : 'Venció'});
        step = 0;
      } else {
        step++;
      }
    }
    lastSeen.set(actual, i);
    net += delta;
    rows.push({spin: i + 1, actual, bets, closed, delta, net});
  }
}
