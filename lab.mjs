import {limits, replayDozens, shadowDecision, wheelOrder} from './motor106.mjs';

export const VERSION = 'E V1.0.9 LAB D5 MEMORIA';
export const DEFAULT_THRESHOLD = 7;
// The ranking is causal: only completed displacements, not the predicted result.
export const D5_DYNAMIC = Object.freeze({window:36,warmup:24});
export const D5_MEMORY = Object.freeze({warmup:24, minimumLead:2});
export const D5_LONG_WINDOW = 72;
export function displacement(previous, actual, mode) {
  const w=wheelOrder[mode];
  return (w.indexOf(actual)-w.indexOf(previous)+w.length)%w.length;
}
function arc(start,size) {
  return Array.from({length:5},(_,i)=>(start+i)%size);
}
function rankArcs(freq,current,warmup,minimumLead) {
  const size=freq.length;
  const observations=freq.reduce((sum,n)=>sum+n,0);
  const warming=observations<warmup;
  const score=a=>a.reduce((sum,i)=>sum+freq[i],0);
  const previousHits=score(current);
  let best=[...current],bestHits=previousHits;
  for(let start=0;start<size;start++){
    const a=arc(start,size),h=score(a);
    if(h>bestHits){best=a;bestHits=h;}
  }
  const changed=!warming&&bestHits-previousHits>=minimumLead;
  return {offsets:changed?best:[...current],previousOffsets:[...current],
    hits:changed?bestHits:previousHits,previousHits,bestOffsets:best,bestHits,
    observations,warming,changed,
    reason:warming?'calentamiento':changed?'nuevo_campeon':'mantiene'};
}

export function champion(recent,current,mode='EU',window=D5_DYNAMIC.window) {
  const observed=recent.slice(-window);
  const freq=Array(wheelOrder[mode].length).fill(0);
  for(const offset of observed)freq[offset]++;
  return rankArcs(freq,current,D5_DYNAMIC.warmup,1);
}

export function countDisplacements(hist,mode) {
  const freq=Array(wheelOrder[mode].length).fill(0);
  for(let i=1;i<hist.length;i++)freq[displacement(hist[i-1],hist[i],mode)]++;
  return freq;
}

export function validMemory(counts,mode){
  return Array.isArray(counts)&&counts.length===wheelOrder[mode].length&&
    counts.every(n=>Number.isSafeInteger(n)&&n>=0)&&Number.isSafeInteger(counts.reduce((sum,n)=>sum+n,0));
}

export const machineKey = name => String(name).trim().normalize('NFC').toLowerCase();

export function collectMachineMemory(sessions,mode,machine,startedAt) {
  const before=Date.parse(startedAt);
  const key=machineKey(machine);
  const byLength=sessions.filter(session=>session.mode===mode&&machineKey(session.machine)===key&&
    Array.isArray(session.hist)&&session.hist.length>1&&session.hist.every(n=>wheelOrder[mode].includes(n))&&
    Date.parse(session.spinTimes?.at(-1))<before)
    .sort((a,b)=>b.hist.length-a.hist.length);
  const unique=[];
  for(const item of byLength){
    const duplicate=unique.some(other=>{
      if(item.id&&item.id===other.id)return true;
      const sameStart=item.spinTimes[0]&&item.spinTimes[0]===other.spinTimes[0];
      return (sameStart||item.hist.length>D5_MEMORY.warmup)&&item.hist.every((n,i)=>n===other.hist[i]);
    });
    if(!duplicate)unique.push(item);
  }
  const counts=Array(wheelOrder[mode].length).fill(0);
  for(const item of unique)countDisplacements(item.hist,mode).forEach((n,i)=>{counts[i]+=n;});
  return {counts, sessionIds:unique.map(item=>item.id??null)};
}

// Absolute pocket ranking, separate from relative displacement. Shadow only.
export const HOT = Object.freeze({windows:[100,200],warmup:24});
export function validArc(offsets,mode){
  const size=wheelOrder[mode].length;
  return Array.isArray(offsets)&&offsets.length===5&&offsets.every((n,i)=>
    Number.isInteger(n)&&n>=0&&n<size&&n===(offsets[0]+i)%size);
}
export function numberChampion(past,mode,window,previous=null){
  const wheel=wheelOrder[mode],observed=past.slice(-window);
  const freq=new Map(wheel.map(n=>[n,0]));
  for(const n of observed)freq.set(n,freq.get(n)+1);
  const ascending=['0',...(mode==='US'?['00']:[]),...Array.from({length:36},(_,i)=>String(i+1))];
  const max=Math.max(...freq.values());
  const leaders=ascending.filter(n=>freq.get(n)===max);
  const warming=observed.length<HOT.warmup;
  const incumbent=wheel.includes(previous)?previous:null;
  const pick=warming?incumbent:(leaders.includes(incumbent)?incumbent:leaders[0]);
  return {number:pick,count:pick===null?null:freq.get(pick),observations:observed.length,
    leaders:observed.length?leaders:[],maxCount:observed.length?max:0,warming,
    changed:pick!==incumbent,expected:observed.length/wheel.length};
}
function hotLedger(){return {predictions:0,hits:0,changes:0,overlapD5:0,overlapHits:0,outsideHits:0};}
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
  return {hist,base,neighbors,mode,offsets:[...offsets]};
}

export function settleLab({hist,base,neighbors,mode,offsets}, {threshold=DEFAULT_THRESHOLD,capital=null,audit=true,d5Dynamic=true,hotSeed={},
  d5Selection='rolling36', d5Memory}={}) {
  validateThreshold(threshold);
  if(capital!==null&&(!Number.isSafeInteger(capital)||capital<0))throw new Error('Caja inválida');
  const summaries = {dozen:ledger(),d5:ledger(),combined:ledger(),simultaneous:0,
    d5ArcChanges:0,maxD5Step:0,idle:0,idleBeforeD5:0,shadowHits:0,suspended:0,enabled:0,observing:0};
  const rows = [];
  let step=1, streak=0, losses=0, inSeries=false;
  let stoppedAt=null, lastDozenUnfinished=false;
  const dynamic=d5Dynamic;
  const useMemory=dynamic&&d5Selection==='machineMemory';
  const window=d5Selection==='rolling72'?D5_LONG_WINDOW:D5_DYNAMIC.window;
  if(useMemory&&d5Memory!==undefined&&!validMemory(d5Memory,mode))throw new Error('Memoria incompatible con la rueda.');
  const memory=useMemory?(d5Memory?.slice()??Array(wheelOrder[mode].length).fill(0)):null;
  const historicalObservations=memory?.reduce((sum,n)=>sum+n,0)??0;
  const past=[];
  const hotActive={100:hotSeed?.[100]??null,200:hotSeed?.[200]??null};
  summaries.hot={100:hotLedger(),200:hotLedger()};
  function hotProjection(candidate){
    return Object.fromEntries(HOT.windows.map(w=>{
      const projection=numberChampion(past,mode,w,hotActive[w]);
      hotActive[w]=projection.number;
      return [w,{...projection,inD5:projection.number!==null&&!!candidate?.nums.includes(projection.number)}];
    }));
  }
  const recent=[];
  let activeOffsets=[...offsets];
  // Count genuine recent absence of a replacement arc, not that of its predecessor.
  let idleTransitions=[];
  function project(dozen,reference) {
    const selection=useMemory?{
      ...rankArcs(memory,activeOffsets,D5_MEMORY.warmup,D5_MEMORY.minimumLead),
      historicalObservations, method:d5Selection,
    }:dynamic?champion(recent,activeOffsets,mode,window):
      {offsets:[...activeOffsets],changed:false,warming:false,reason:'fijo'};
    if(selection.changed){
      activeOffsets=[...selection.offsets];
      if(!inSeries){
        streak=0;
        for(let i=idleTransitions.length-1;i>=0&&!activeOffsets.includes(idleTransitions[i]);i--)streak++;
      }
    }
    const nums=dynamic&&reference!==undefined?d5Proposal(reference,mode,step,activeOffsets).nums:neighbors.get(reference);
    const status=inSeries ? (dozen?'suspendido':'activo') :
      nums&&streak>=threshold ? (dozen?'habilitado':'activo') : 'observando';
    const unit=D5_SCALE[step-1];
    const candidate=nums?{family:'D5',id:'D5',k:5,reference,step,unit,exposure:5*unit,nums,...(dynamic?{offsets:[...activeOffsets]}:{})}:null;
    return {status, candidate, selection, d5:status==='activo'?candidate:null};
  }
  for(const row of base.rows){
    const dozen=row.bets[0]??null;
    const {status,candidate,d5,selection}=project(dozen,hist[row.spin-2]);
    const hot=hotProjection(candidate);
    for(const w of HOT.windows){
      const h=hot[w],l=summaries.hot[w];
      h.hit=h.number===null?null:h.number===row.actual;
      l.changes+=Number(h.changed);
      if(h.number!==null){l.predictions++;l.hits+=Number(h.hit);
        l.overlapD5+=Number(h.inD5);l.overlapHits+=Number(h.inD5&&h.hit);
        l.outsideHits+=Number(!h.inD5&&h.hit);}
    }
    past.push(row.actual);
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
    const before=audit?{threshold,streak,status,step,losses,inSeries,selection}:null;
    if(executed){
      summaries.d5ArcChanges+=Number(selection.changed);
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
        if(hitD5||exhaustedD5){step=1;streak=0;losses=0;inSeries=false;idleTransitions=[];}
        else{step++;losses+=d5.exposure;inSeries=true;}
      }else if(!inSeries&&candidate){
        streak=theory?0:streak+1;
      }
    }
    if(dynamic&&row.spin>1){
      const offset=displacement(hist[row.spin-2],row.actual,mode);
      if(useMemory)memory[offset]++;
      else{
        recent.push(offset);
        if(recent.length>window)recent.shift();
      }
      if(executed&&!d5&&!inSeries)idleTransitions.push(offset);
    }
    if(audit)rows.push({spin:row.spin,actual:row.actual,proposals:{dozen,d5},stakes:stakesFor(dozen,d5),
      hotObservation:hot,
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
  const {status,candidate,d5,selection}=project(dozen,hist.at(-1));
  const hot=hotProjection(candidate);
  const pending={hot,spin:hist.length+1,proposals:{dozen,d5},stakes:audit?stakesFor(dozen,d5):null,
    family:dozen?'docena':d5?'D5':null,d5State:{threshold,status,candidate,streak,step,losses,inSeries,selection},
    series:{dozen:stoppedAt?lastDozenUnfinished:Boolean(dozen&&dozen.step>1),d5:inSeries}};
  return {base,rows,summaries,pending,stoppedAt};
}

export function replayLab(hist,mode,{neuralActive=false,d5Offsets,...options}={}) {
  return settleLab(prepareLab(hist,mode,neuralActive,d5Offsets),options);
}
