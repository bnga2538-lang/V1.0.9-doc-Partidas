import {color, pockets, limits, replayDozens, shadowDecision, wheelOrder} from './motor106.mjs';
import {VERSION, INITIAL_BANK, D5_DYNAMIC, D5_MEMORY, D5_LONG_WINDOW, HOT, validArc, validMemory,
  d5OffsetsForWheel, D5_SCALE, DEFAULT_THRESHOLD, validateThreshold, replayLab, collectMachineMemory, machineKey} from './lab.mjs?revision=serie-e-109-lab-d5-memoria01';
import {observerBatches, restoreRotorRecords, describeRotor, timeBetweenEntries} from './rotor.mjs?revision=serie-e-109-lab-d5-rotor01';
const cls = color;
const $=id=>document.getElementById(id);
const LEGACY_KEY='ruletero-e-v109-lab-session';
const KEY='ruletero-e-v109-lab-d5-din-ab-session';
const ARCHIVE_KEY=KEY+'-archive';
const RULES=10906;
const D5_METHODS=new Set(['rolling36','rolling72','machineMemory']);
const PREF_KEY=KEY+'-threshold';
let preference=DEFAULT_THRESHOLD;
let session=null,result=null;
let observerChoices=[];
const text=(id,v)=>$(id).textContent=v;
const node=(tag,value,cl)=>{
  const e=document.createElement(tag);
  e.textContent=value;
  if(cl)e.className=cl;
  return e;
};
const put=(id,items)=>$(id).replaceChildren(...items);
const stamp=()=>new Date().toISOString();
const validStamp=s=>typeof s==='string'&&!Number.isNaN(Date.parse(s));
function save(){
  try{localStorage.setItem(KEY,JSON.stringify(session));$('status').hidden=true;}
  catch{ $('status').hidden=false;text('status','Error de guardado. Exporta un respaldo.');}
}
// Seeds from the latest accessible verified runs, replayed causally on this engine.
const BOOTSTRAP=[
  {mode:'EU',machine:'Mega 2',at:'2026-12-29T02:03:39.838Z',id:'ab33828a-b3f4-49f2-baf1-79c097101fa7',arc:[2,3,4,5,6],hot:{100:'17',200:'17'}},
  {mode:'EU',machine:'Mega 502',at:'2026-12-28T21:35:06.123Z',id:'18f12170-476f-410e-91c5-bcf9ca852739',arc:[17,18,19,20,21],hot:{100:'13',200:'13'}},
  {mode:'US',machine:'Pp10',at:'2026-12-27T16:51:00.964Z',id:'c63910ae-e809-4308-8864-120575c3909a',arc:[11,12,13,14,15],hot:{100:'12',200:'12'}}
];
function savedD5Offsets(saved){
  const arc=saved.championSeed?.arc??saved.d5Offsets??saved.parameters?.d5Offsets;
  return validArc(arc,saved.mode)?[...arc]:[...d5OffsetsForWheel(saved.mode)];
}
function savedHot(saved){
  const hot=saved.championSeed?.hot??{};
  return Object.fromEntries(HOT.windows.map(w=>[w,pockets(saved.mode).includes(hot[w])?hot[w]:null]));
}
function replayOptions(saved){
  return {threshold:saved.threshold,neuralActive:saved.neuralActive,d5Offsets:savedD5Offsets(saved),
    hotSeed:savedHot(saved),d5Selection:saved.d5Selection??'rolling36',d5Memory:saved.championSeed?.memory?.counts};
}
function newSeed(mode,machine,at){
  const candidates=BOOTSTRAP.filter(x=>x.mode===mode&&Date.parse(x.at)<Date.parse(at));
  for(const {session:old} of readArchives()){
    if(old.mode!==mode||old.hist.length<D5_DYNAMIC.warmup+1)continue;
    const ended=old.spinTimes?.filter(validStamp).at(-1);
    if(!validStamp(ended)||Date.parse(ended)>=Date.parse(at))continue;
    candidates.push({mode,machine:old.machine,at:ended,id:old.id,old});
  }
  candidates.sort((a,b)=>Number(machineKey(b.machine)===machineKey(machine))-Number(machineKey(a.machine)===machineKey(machine))||Date.parse(b.at)-Date.parse(a.at));
  const best=candidates[0];
  if(!best)return {mode,machine:null,at:null,id:null,arc:[...d5OffsetsForWheel(mode)],hot:{100:null,200:null}};
  if(best.old){
    const old=best.old;
    const last=replayLab(old.hist,old.mode,replayOptions(old)).pending;
    return {mode,machine:old.machine,at:best.at,id:old.id,arc:last.d5State.selection.offsets,
      hot:{100:last.hot[100].number,200:last.hot[200].number}};
  }
  return best;
}
function startSeed(mode,machine,at,selection){
  const seed=newSeed(mode,machine,at);
  const ownMachine=seed.machine&&machineKey(seed.machine)===machineKey(machine);
  const arc=ownMachine?seed.arc:[...d5OffsetsForWheel(mode)];
  if(selection!=='machineMemory')return {...seed,arc};
  const memory=collectMachineMemory(readArchives().map(entry=>entry.session),mode,machine,at);
  return {...seed,arc,memory};
}
function validate(raw){
  if(!raw||!Object.hasOwn(wheelOrder,raw.mode)||typeof raw.machine!=='string'||!raw.machine.trim()||
    !Array.isArray(raw.hist)||raw.hist.some(n=>!pockets(raw.mode).includes(n)))throw Error('Respaldo inválido');
  const own=raw.rules===RULES;
  const previous=raw.rules===10905;
  const d5Selection=raw.d5Selection??'rolling36';
  if(!D5_METHODS.has(d5Selection))throw Error('Selector D5 incompatible.');
  if(raw.championSeed&&!validArc(raw.championSeed.arc,raw.mode))throw Error('Semilla de arco incompatible con la rueda');
  if(raw.championSeed?.memory&&!validMemory(raw.championSeed.memory.counts,raw.mode))
    throw Error('Memoria D5 incompatible con la rueda.');
  if(Array.isArray(raw.wheelOrder) && raw.wheelOrder.join(',')!==wheelOrder[raw.mode].join(','))
    throw Error('El orden de rueda del respaldo no corresponde a esta revisión');
  const hasLabTimes=own||previous||[10702,10801,10901,10902,10903,10904].includes(raw.rules);
  const times=hasLabTimes&&Array.isArray(raw.spinTimes)?raw.spinTimes:[];
  const threshold=validateThreshold((own||previous||[10903,10904].includes(raw.rules))?raw.threshold:preference);
  const rotorRecords=(own||previous||[10903,10904].includes(raw.rules))?(raw.rotorMeasurements??raw.rows?.map(row=>row.rotor?.registro??null)):null;
  return {
    mode:raw.mode,machine:raw.machine.trim(),hist:[...raw.hist],settings:limits,rules:RULES,version:VERSION,threshold,
    d5Offsets:savedD5Offsets(raw),d5Selection,
    championSeed:raw.championSeed??{mode:raw.mode,machine:null,at:null,id:null,arc:savedD5Offsets(raw),hot:{100:null,200:null}},
    shadow:raw.shadow===true,neuralActive:raw.neuralActive===true,
    id:typeof raw.id==='string'?raw.id:(crypto.randomUUID?.() ?? String(Date.now())),
    startedAt:validStamp(raw.startedAt)?raw.startedAt:null,
    spinTimes:raw.hist.map((_,i)=>validStamp(times[i])?times[i]:null),
    rotorMeasurements:restoreRotorRecords(rotorRecords,raw.hist,raw.mode),
    corrections:hasLabTimes&&Array.isArray(raw.corrections)?raw.corrections:[],
    source:own||previous?raw.source??'captura_lab':(raw.version??'registro_importado'),
  };
}
function init(){
  $('setup').hidden=!!session;$('work').hidden=!session;
  $('d5Threshold').disabled=!!session;
  $('saveThreshold').disabled=!!session;
  if(!session){
    $('neuralActive').checked=false;$('d5Threshold').value=String(preference);
    text('rotorCount','');return;
  }
  $('d5Threshold').value=String(session.threshold);
  const numbers=pockets(session.mode);
  const keys=[];
  for(const n of numbers){
    const button=node('button',n,cls(n));
    if(n==='0'&&session.mode==='EU')button.style.gridColumn='span 3';
    if(n==='00')button.style.gridColumn='span 2';
    button.dataset.number=n;
    button.onclick=()=>{
      session.hist.push(n);session.spinTimes.push(stamp());session.rotorMeasurements.push(null);render();
    };
    keys.push(button);
  }
  put('keys',keys);render();
}
function render(){
  result=replayLab(session.hist,session.mode,replayOptions(session));
  const {base,summaries:s,rows,pending}=result;
  const {dozen,d5}=pending.proposals;
  const d=pending.d5State;
  $('activePolicy').hidden=!session.neuralActive;
  $('shadowMode').checked=session.shadow;
  $('shadowStats').hidden=!session.shadow;
  if(session.shadow){
    const shadow=replayDozens(session.hist,session.mode,limits,session.neuralActive?undefined:shadowDecision);
    text('shadowStats',(session.neuralActive?'Docena regla 7/10':'Docena con red en sombra')+' · Neto '+shadow.net);
  }
  renderHistory();renderChips();
  $('undo').disabled=!session.hist.length;
  const next=(dozen?.exposure??0)+(d5?.exposure??0);
  const change=base.photo?(' · Foto '+base.photo.hits+'/10 · '+(base.photo.applied===false?'Mantiene '+base.photo.previous:base.photo.selected)):'';
  text('pendingList',next?'Próximo giro · Total: '+next+' fichas'+change:'Próximo giro · Pasar');
  text('activeSteps',[
    dozen?'Docena: paso '+dozen.step+'/11 · '+dozen.exposure+' fichas':'Docena: sin propuesta',
    d5?'D5: paso '+d5.step+'/'+D5_SCALE.length+' · '+d5.exposure+' fichas':'D5: paso pendiente '+d.step+'/'+D5_SCALE.length
  ].join('  |  '));
  const state=!d.candidate?'observando · espera el primer resultado':d.status;
  const selector=session.d5Selection==='machineMemory'?'Memoria de máquina (+'+
    d.selection.historicalObservations+' desplazamientos previos)':session.d5Selection==='rolling72'?'Ventana 72':'Ventana 36';
  text('d5State','D5 '+state+' · Umbral '+d.threshold+' · Ausencia '+d.streak+
    (d.inSeries?' · Pérdidas de la serie '+d.losses:'')+
    (' · Arco D'+d.selection.offsets[0]+'–D'+d.selection.offsets.at(-1)+' · '+d.selection.hits+'/'+d.selection.observations+
     (d.selection.warming?' (aprendizaje)':'')+' · '+selector));
  text('hotState','Plenos en sombra · '+HOT.windows.map(w=>{
    const h=pending.hot[w],l=s.hot[w];return 'W'+w+': '+(h.number??'—')+' ('+(h.count??0)+'/'+h.observations+') · prospectivo '+l.hits+'/'+l.predictions+(h.inD5?' · coincide D5':'');
  }).join(' | ')+(session.championSeed?.machine?' · Semilla: '+session.championSeed.machine:''));
  text('activeFamily','Familia activa: '+(pending.family??'ninguna'));
  const metrics=[['Caja simulada',INITIAL_BANK+s.combined.net],['Neto',s.combined.net],['Giros',rows.length],['Exposición',next]];
  put('ledger',metrics.map(([label,value])=>{
    const item=node('div','');item.append(node('b',value),node('small',label));return item;
  }));
  text('familyBalances','Neto docena '+s.dozen.net+' · Neto D5 '+s.d5.net);
  text('engines',session.machine+' · '+session.mode+' · Exposición ejecutada '+s.combined.exposure+
    ' · Capital mínimo '+s.combined.capitalRequired+' · Retroceso '+s.combined.maxDrawdown+
    ' · Agotes docena/D5 '+s.dozen.exhaustions+'/'+s.d5.exhaustions);
  const last=rows.at(-1);
  text('ops',last?[
    'Giro '+last.spin+' · salió '+last.actual,
    'Δ docena '+last.delta.dozen+' · Δ D5 '+last.delta.d5+' · Δ total '+last.delta.combined,
    last.hits.both?'Acierto simultáneo':'',
    last.exhausted.dozen?'Docena agotada':'',last.exhausted.d5?'D5 agotada':'',
  ].filter(Boolean).join(' · '):'');
  const measured=session.rotorMeasurements.filter(Boolean).length;
  text('rotorCount',measured?measured+' giros con observaciones del rotor':'Sesión sin mediciones del rotor');
  save();
}
function renderHistory() {
  const history = $('history');
  const chips = session.hist.slice().reverse().map((number, index) => {
    const chip = node('span', number, cls(number));
    if (index === 0) chip.classList.add('latest');
    return chip;
  });
  put('history', chips);
  history.scrollLeft = 0;
}


function renderChips(){
  if(!session||!result)return;
  const board=$('tableboard').getBoundingClientRect();
  if(!board.width)return;
  const keys=new Map([...$('keys').children].map(key=>[key.dataset.number,key]));
  put('overlay',Object.entries(result.pending.stakes).map(([number,stake])=>{
    const rect=keys.get(number).getBoundingClientRect();
    const chip=node('span',String(stake.total),'simchip');
    chip.dataset.pocket=number;
    chip.style.left=(rect.right-board.left-16)+'px';
    chip.style.top=(rect.top+rect.height/2-board.top)+'px';
    chip.title='Pleno '+number+' · Docena '+stake.dozen+' · D5 '+stake.d5;
    return chip;
  }));
}
window.addEventListener('resize',renderChips);
if(typeof ResizeObserver!=='undefined')new ResizeObserver(renderChips).observe($('tableboard'));
$('shadowMode').onchange=()=>{session.shadow=$('shadowMode').checked;render();};
$('start').onclick=()=>{
  try{
    const mode=$('mode').value,machine=$('machine').value,startedAt=stamp(),d5Selection=$('d5Selector').value;
    session=validate({mode,machine,hist:[],rules:RULES,startedAt,d5Selection,
      championSeed:startSeed(mode,machine,startedAt,d5Selection),threshold:preference,neuralActive:$('neuralActive').checked});
    init();
  }catch(error){alert(error.message);}
};
$('undo').onclick=()=>{
  if(!session.hist.length)return;
  const rotor=session.rotorMeasurements.pop();
  session.corrections.push({spin:session.hist.length,removed:session.hist.pop(),
    recordedAt:session.spinTimes.pop(),correctedAt:stamp(),...(rotor?{rotor}:{})});
  render();
};
$('reset').onclick=()=>{
  if(!confirm('¿Nueva sesión? La actual quedará en Respaldos automáticos.'))return;
  try{archive(session);localStorage.setItem(KEY,'null');session=null;init();}
  catch(error){alert(error.message);}
};
function download(name,data,mime){
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type:mime}));
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function exportSession(saved){
  const d5Offsets=savedD5Offsets(saved);
  const options=replayOptions(saved);
  const computed=replayLab(saved.hist,saved.mode,options);
  const {rotorMeasurements,d5Offsets:storedOffsets,...header}=saved;
  return {...header,d5Selection:options.d5Selection,exportedAt:stamp(),wheelOrder:[...wheelOrder[saved.mode]],
    parameters:{threshold:11,d5Threshold:saved.threshold,d5Offsets,d5Scale:D5_SCALE,
      d5Selection:options.d5Selection,d5CurrentOffsets:computed.pending.d5State.selection.offsets,
      d5Dynamic:options.d5Selection==='machineMemory'?D5_MEMORY:options.d5Selection==='rolling72'?{...D5_DYNAMIC,window:D5_LONG_WINDOW}:D5_DYNAMIC,
      hotControl:HOT,mode:'sin_limite',displayBank:INITIAL_BANK},
    rows:computed.rows.map(row=>({...row,recordedAt:saved.spinTimes[row.spin-1]??null,
      intervaloRegistroMs:timeBetweenEntries(saved.spinTimes,row.spin-1),rotor:describeRotor(rotorMeasurements[row.spin-1])})),
    summaries:computed.summaries,pending:computed.pending};
}
const csv=rows=>rows.map(row=>row.map(value=>'"'+String(value??'').replaceAll('"','""')+'"').join(',')).join('\n');
const name='RULETERO_E_V109_LAB_D5_DIN_AB_';
function exportJSON(saved){
  download(name+saved.id+'.json',JSON.stringify(exportSession(saved),null,2),'application/json');
}
$('json').onclick=()=>exportJSON(session);
$('csv').onclick=()=>download(name+'numeros.csv',csv([['giro','numero'],...session.hist.map((n,i)=>[i+1,n])]),'text/csv');
$('tech').onclick=()=>download(name+'tecnico.csv',csv([
  ['giro','hora_utc','resultado','docena','paso_docena','D5','paso_D5','estado_D5','arco_D5','cambio_D5','aciertos_ventana_D5','observaciones_ventana_D5','ausencia_D5','acierto_teorico_D5','pleno_W100','frecuencia_W100','n_W100','acierto_W100','coincide_D5_W100','pleno_W200','frecuencia_W200','n_W200','acierto_W200','coincide_D5_W200','fichas_por_numero','delta_docena','delta_D5','neto_combinado','intervalo_registro_ms'],
  ...result.rows.map(r=>[r.spin,session.spinTimes[r.spin-1],r.actual,
    r.proposals.dozen?.nums.join(' '),r.proposals.dozen?.step,r.proposals.d5?.nums.join(' '),r.proposals.d5?.step,
    r.d5Observation.status,r.d5Observation.selection.offsets.join(' '),r.d5Observation.selection.changed,r.d5Observation.selection.hits,r.d5Observation.selection.observations,r.d5Observation.streak,r.d5Observation.theoreticalHit,
    ...HOT.windows.flatMap(w=>{const h=r.hotObservation[w];return [h.number,h.count,h.observations,h.hit,h.inD5];}),
    JSON.stringify(r.stakes),r.delta.dozen,r.delta.d5,r.balances.combined,timeBetweenEntries(session.spinTimes,r.spin-1)]),
]),'text/csv');
$('import').onclick=()=>$('file').click();
$('file').onchange=async()=>{
  try{
    const file=$('file').files[0];if(!file)return;
    const raw=await file.text();
    let next;
    if(file.name.toLowerCase().endsWith('.json'))next=validate(JSON.parse(raw));
    else{
      const lines=raw.trim().split(/\r?\n/);
      if(lines[0].replaceAll('"','')!=='giro,numero')throw Error('CSV no reconocido');
      const hist=lines.slice(1).map((line,i)=>{
        const [spin,number]=line.replaceAll('"','').split(',');
        if(Number(spin)!==i+1)throw Error('Cronología inválida');
        return number;
      });
      next=validate({mode:session.mode,machine:session.machine,hist,rules:RULES,source:'CSV importado',
        d5Selection:session.d5Selection,neuralActive:session.neuralActive,threshold:session.threshold});
    }
    if(confirm('¿Recalcular este historial con su selector D5 guardado? La sesión actual quedará archivada.')){
      archive(session);session=next;init();
    }
  }catch(error){alert(error.message);}
  finally{$('file').value='';}
};
function showObserverChoices(choices) {
  observerChoices=choices;
  $('rotorBatches').hidden=!choices.length;
  put('rotorBatch',choices.map((batch,index)=>{
    const item=node('option',batch.machine+' · Tanda '+batch.observation+' · '+(batch.hist.length-1)+' giros · '+new Date(batch.startedAt).toLocaleString('es-CL'));
    item.value=String(index);return item;
  }));
}
$('rotorFile').onchange=async()=>{
  const file=$('rotorFile').files[0];
  if(!file)return;
  try{
    showObserverChoices(observerBatches(JSON.parse(await file.text())));
    text('rotorStatus','Selecciona la tanda que quieres cargar.');
  }catch(error){
    showObserverChoices([]);text('rotorStatus',error.message);
  }finally{$('rotorFile').value='';}
};
$('loadRotor').onclick=()=>{
  try{
    const batch=observerChoices[Number($('rotorBatch').value)];
    if(!batch)return;
    const d5Selection=session?.d5Selection??$('d5Selector').value;
    const next=validate({...batch,rules:RULES,d5Selection,
      championSeed:startSeed(batch.mode,batch.machine,batch.startedAt,d5Selection),threshold:session?.threshold??preference,
      neuralActive:session?.neuralActive??$('neuralActive').checked});
    if(session?.hist.length&&!confirm('¿Cargar esta tanda como sesión nueva? La sesión actual quedará archivada.'))return;
    archive(session);session=next;init();
    text('rotorStatus','Tanda '+batch.observation+' cargada.');
  }catch(error){text('rotorStatus',error.message);}
};
const readArchives=()=>JSON.parse(localStorage.getItem(ARCHIVE_KEY)??'[]');
function archive(current){
  if(!current?.hist.length)return;
  const entries=readArchives().filter(item=>item.session.id!==current.id);
  entries.unshift({savedAt:stamp(),session:current});
  localStorage.setItem(ARCHIVE_KEY,JSON.stringify(entries));
  renderArchives();
}
function renderArchives(){
  try{
    const entries=readArchives();
    text('archiveStatus',entries.length?'':'Todavía no hay sesiones archivadas.');
    put('archives',entries.map(({session:saved,savedAt})=>{
      const row=node('section',saved.machine+' · '+saved.hist.length+' giros · '+new Date(savedAt).toLocaleString('es-CL'));
      const button=node('button','Descargar JSON');button.onclick=()=>exportJSON(saved);
      row.append(document.createElement('br'),button);return row;
    }));
  }catch(error){text('archiveStatus',error.message);}
}
function renderLegacyArchive(){
  try{
    const active=JSON.parse(localStorage.getItem(LEGACY_KEY)??'null');
    const archives=JSON.parse(localStorage.getItem(LEGACY_KEY+'-archive')??'[]');
    const legacy=[active,...archives.map(item=>item.session)].filter(saved=>saved?.hist?.length);
    const unique=[...new Map(legacy.reverse().map(saved=>[saved.id,saved])).values()].reverse();
    $('legacyArchive').hidden=!unique.length;
    put('legacyRows',unique.map(saved=>{
      const row=node('section',saved.machine+' · '+saved.hist.length+' giros');
      const button=node('button','Descargar JSON de giros');
      button.onclick=()=>download('RULETERO_E_V109_HISTORIAL_'+saved.id+'.json',JSON.stringify(saved,null,2),'application/json');
      row.append(document.createElement('br'),button);return row;
    }));
  }catch{$('legacyArchive').hidden=true;}
}
$('thresholdForm').onsubmit=event=>{
  event.preventDefault();
  if(session)return;
  try{
    const input=$('d5Threshold').value.trim();
    if(!/^\d+$/.test(input))throw Error('Umbral D5: ingresa un entero de 3 a 10.');
    const value=validateThreshold(Number(input));
    localStorage.setItem(PREF_KEY,String(value));preference=value;
    text('settingsStatus','Umbral guardado para la siguiente permanencia.');
  }catch(error){text('settingsStatus',error.message);}
};
renderArchives();
renderLegacyArchive();
try{
  const value=localStorage.getItem(PREF_KEY);
  if(value!==null)preference=validateThreshold(Number(value));
}catch{preference=DEFAULT_THRESHOLD;}
try{
  const saved=JSON.parse(localStorage.getItem(KEY)??'null');
  if(saved)session=validate(saved);
}catch(error){
  text('settingsStatus','Error al recuperar: '+error.message);
  $('start').disabled=true;
}
init();
if('serviceWorker'in navigator&&(location.protocol==='https:'||location.hostname==='localhost')){
  navigator.serviceWorker.register('./sw.js').catch(console.warn);
}
