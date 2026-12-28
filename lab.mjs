import {limits, replayDozens, shadowDecision, wheelOrder} from './motor106.mjs';

export const VERSION = 'E V1.0.9 LAB D5';
export const DEFAULT_THRESHOLD = 7;

export function validateThreshold(value) {
  if (!Number.isInteger(value) || value < 3 || value > 10) throw new Error('Umbral D5: ingresa un entero de 3 a 10.');
  return value;
}
export const D5_OFFSETS = Object.freeze([11,12,13,14,15]);
const EUROPEAN_D5_OFFSETS = Object.freeze([15,16,17,18,19]);
const LEGACY_EUROPEAN_D5_OFFSETS = Object.freeze([4,5,6,7,8]);
export const D5_SCALE = Object.freeze([1,1,1,1,1,2,2,2,3,3,4,4,5,6,7,8,9,11,12,14,16,19,22,26,30,35,40,47,54]);
export const INITIAL_BANK = 500;

export function d5OffsetsForWheel(mode, legacyEuropean = false) {
  if (mode !== 'EU') return D5_OFFSETS;
  return legacyEuropean ? LEGACY_EUROPEAN_D5_OFFSETS : EUROPEAN_D5_OFFSETS;
}

export function d5Proposal(previous, mode, step, offsets=d5OffsetsForWheel(mode)) {
  if (previous === undefined) return null;
  const wheel = wheelOrder[mode];
  const index = wheel.indexOf(previous);
  const unit = D5_SCALE[step-1];
  if (index < 0 || !unit) throw new Error('Referencia o paso D5 inválido');
  return {
    family:'D5', id:'D5', k:5, reference:previous, step, unit, exposure:5*unit,
    nums:offsets.map(offset => wheel[(index+offset)%wheel.length]),
  };
}

export function stakesFor(dozen, d5) {
  const stakes = Object.create(null);
  for (const [family, bet] of [['dozen',dozen],['d5',d5]]) {
    if (!bet) continue;
    for (const pocket of bet.nums) {
      const entry = stakes[pocket] ??= {dozen:0,d5:0,total:0};
      entry[family] += bet.unit;
      entry.total += bet.unit;
    }
  }
  return stakes;
}

function ledger() {
  return {net:0, exposure:0, bets:0, hits:0, exhaustions:0,
    peak:0, minimum:0, maxDrawdown:0, capitalRequired:0};
}
function update(a, cost, delta, hit, exhausted) {
  a.capitalRequired = Math.max(a.capitalRequired,cost-a.net);
  a.net += delta;
  a.exposure += cost;
  a.bets += Number(cost>0);
  a.hits += Number(hit);
  a.exhaustions += Number(exhausted);
  a.peak = Math.max(a.peak,a.net);
  a.minimum = Math.min(a.minimum,a.net);
  a.maxDrawdown = Math.max(a.maxDrawdown,a.peak-a.net);
}

export function prepareLab(hist, mode, neuralActive=false, offsets=d5OffsetsForWheel(mode)) {
  const base = replayDozens(hist,mode,limits,neuralActive ? shadowDecision : undefined);
  const neighbors = new Map(wheelOrder[mode].map(n=>[n,d5Proposal(n,mode,1,offsets).nums]));
  return {hist,base,neighbors};
}

export function settleLab({hist,base,neighbors}, {threshold=DEFAULT_THRESHOLD,capital=null,audit=true}={}) {
  validateThreshold(threshold);
  if(capital!==null&&(!Number.isSafeInteger(capital)||capital<0))throw new Error('Caja inválida');
  const summaries = {dozen:ledger(),d5:ledger(),combined:ledger(),simultaneous:0,
    maxD5Step:0,idle:0,idleBeforeD5:0,shadowHits:0,suspended:0,enabled:0,observing:0};
  const rows = [];
  let step=1, streak=0, losses=0, inSeries=false;
  let stoppedAt=null, lastDozenUnfinished=false;
  function project(dozen,reference) {
    const nums=neighbors.get(reference);
    const status=inSeries ? (dozen?'suspendido':'activo') :
      nums&&streak>=threshold ? (dozen?'habilitado':'activo') : 'observando';
    const unit=D5_SCALE[step-1];
    const candidate=nums?{family:'D5',id:'D5',k:5,reference,step,unit,exposure:5*unit,nums}:null;
    return {status, candidate, d5:status==='activo'?candidate:null};
  }
  for(const row of base.rows){
    const dozen=row.bets[0]??null;
    const {status,candidate,d5}=project(dozen,hist[row.spin-2]);
    const exposure=(dozen?.exposure??0)+(d5?.exposure??0);
    const available=capital===null?null:capital+summaries.combined.net;
    if(stoppedAt===null&&available!==null&&exposure>available){
      stoppedAt={spin:row.spin,available,exposure,shortfall:exposure-available};
    }
    const executed=stoppedAt===null;
    const theory=candidate?candidate.nums.includes(row.actual):null;
    const hitDozen=executed&&!!dozen&&row.delta>0;
    const hitD5=executed&&!!d5&&theory===true;
    const exhaustedDozen=executed&&row.closed.some(item=>item.outcome==='Venció');
    const exhaustedD5=executed&&!!d5&&!hitD5&&step===D5_SCALE.length;
    const deltaDozen=executed?row.delta:0;
    const deltaD5=executed&&d5?(hitD5?31*d5.unit:-d5.exposure):0;
    const before=audit?{threshold,streak,status,step,losses,inSeries}:null;
    if(executed){
      update(summaries.dozen,dozen?.exposure??0,deltaDozen,hitDozen,exhaustedDozen);
      update(summaries.d5,d5?.exposure??0,deltaD5,hitD5,exhaustedD5);
      update(summaries.combined,exposure,deltaDozen+deltaD5,hitDozen||hitD5,
        Number(exhaustedDozen)+Number(exhaustedD5));
      summaries.idle+=Number(exposure===0);
      summaries.idleBeforeD5+=Number(!dozen);
      summaries.suspended+=Number(status==='suspendido');
      summaries.enabled+=Number(status==='habilitado');
      summaries.observing+=Number(status==='observando');
      summaries.shadowHits+=Number(!d5&&theory===true);
      lastDozenUnfinished=!!dozen&&!hitDozen&&!exhaustedDozen;
      if(d5){
        summaries.maxD5Step=Math.max(summaries.maxD5Step,step);
        if(hitD5||exhaustedD5){step=1;streak=0;losses=0;inSeries=false;}
        else{step++;losses+=d5.exposure;inSeries=true;}
      }else if(!inSeries&&candidate){
        streak=theory?0:streak+1;
      }
    }
    if(audit)rows.push({spin:row.spin,actual:row.actual,proposals:{dozen,d5},stakes:stakesFor(dozen,d5),
      d5Observation:{...before,candidate,theoreticalHit:theory,
        after:{streak,step,losses,inSeries}},family:dozen?'docena':d5?'D5':null,
      exposure:{dozen:dozen?.exposure??0,d5:d5?.exposure??0,total:exposure,executed:executed?exposure:0},
      executed,reason:executed?null:'caja_insuficiente_experimento_detenido',
      hits:{dozen:hitDozen,d5:hitD5,both:false},exhausted:{dozen:exhaustedDozen,d5:exhaustedD5},
      delta:{dozen:deltaDozen,d5:deltaD5,combined:deltaDozen+deltaD5},
      balances:{dozen:summaries.dozen.net,d5:summaries.d5.net,combined:summaries.combined.net},
      photo:row.photo??null});
  }
  const dozen=base.bets[0]??null;
  const {status,candidate,d5}=project(dozen,hist.at(-1));
  const pending={spin:hist.length+1,proposals:{dozen,d5},stakes:audit?stakesFor(dozen,d5):null,
    family:dozen?'docena':d5?'D5':null,d5State:{threshold,status,candidate,streak,step,losses,inSeries},
    series:{dozen:stoppedAt?lastDozenUnfinished:Boolean(dozen&&dozen.step>1),d5:inSeries}};
  return {base,rows,summaries,pending,stoppedAt};
}

export function replayLab(hist,mode,{neuralActive=false,d5Offsets,...options}={}) {
  return settleLab(prepareLab(hist,mode,neuralActive,d5Offsets),options);
}
