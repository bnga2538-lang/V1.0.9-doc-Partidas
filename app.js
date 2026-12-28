import {color, pockets, limits, replayDozens, shadowDecision, wheelOrder} from './motor106.mjs';
import {VERSION, INITIAL_BANK, d5OffsetsForWheel, D5_SCALE, DEFAULT_THRESHOLD, validateThreshold, replayLab} from './lab.mjs?revision=serie-e-109-lab-d5-eu1519';
import {observerBatches, restoreRotorRecords, describeRotor, timeBetweenEntries} from './rotor.mjs?revision=serie-e-109-lab-d5-rotor01';
const cls = color;
const $=id=>document.getElementById(id);
const LEGACY_KEY='ruletero-e-v109-lab-session';
const KEY='ruletero-e-v109-lab-d5-session';
const ARCHIVE_KEY=KEY+'-archive';
const RULES=10903;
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
function savedD5Offsets(saved){
  const legacy = d5OffsetsForWheel(saved.mode,true);
  // Los guardados de la revisión anterior no registraban el arco en la sesión local.
  const useLegacy = !saved.d5Offsets || saved.d5Offsets.join()===legacy.join();
  return d5OffsetsForWheel(saved.mode,useLegacy);
}
function validate(raw,{restore=false}={}){
  if(!raw||!Object.hasOwn(wheelOrder,raw.mode)||typeof raw.machine!=='string'||!raw.machine.trim()||
    !Array.isArray(raw.hist)||raw.hist.some(n=>!pockets(raw.mode).includes(n)))throw Error('Respaldo inválido');
  const own=raw.rules===RULES;
  if(Array.isArray(raw.wheelOrder) && raw.wheelOrder.join(',')!==wheelOrder[raw.mode].join(','))
    throw Error('El orden de rueda del respaldo no corresponde a esta revisión');
  const hasLabTimes=own||[10702,10801,10901,10902].includes(raw.rules);
  const times=hasLabTimes&&Array.isArray(raw.spinTimes)?raw.spinTimes:[];
  const threshold=validateThreshold(own?raw.threshold:preference);
  const rotorRecords=own?(raw.rotorMeasurements??raw.rows?.map(row=>row.rotor?.registro??null)):null;
  return {
    mode:raw.mode,machine:raw.machine.trim(),hist:[...raw.hist],settings:limits,rules:RULES,version:VERSION,threshold,
    d5Offsets:restore?savedD5Offsets(raw):d5OffsetsForWheel(raw.mode),
    shadow:raw.shadow===true,neuralActive:raw.neuralActive===true,
    id:typeof raw.id==='string'?raw.id:(crypto.randomUUID?.() ?? String(Date.now())),
    startedAt:validStamp(raw.startedAt)?raw.startedAt:null,
    spinTimes:raw.hist.map((_,i)=>validStamp(times[i])?times[i]:null),
    rotorMeasurements:restoreRotorRecords(rotorRecords,raw.hist,raw.mode),
    corrections:hasLabTimes&&Array.isArray(raw.corrections)?raw.corrections:[],
    source:own?raw.source??'captura_lab':(raw.version??'registro_importado'),
  };
}
function init(){
  $('setup').hidden=!!session;$('work').hidden=!session;
  $('d5Threshold').disabled=!!session;
  $('saveThreshold').disabled=!!session;
  const europeanOffsets=session?.mode==='EU'?savedD5Offsets(session):d5OffsetsForWheel('EU');
  text('europeanD5Arc','D'+europeanOffsets[0]+'–D'+europeanOffsets.at(-1));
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
  result=replayLab(session.hist,session.mode,{neuralActive:session.neuralActive,threshold:session.threshold,
    d5Offsets:session.d5Offsets});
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
  text('d5State','D5 '+state+' · Umbral '+d.threshold+' · Ausencia '+d.streak+
    (d.inSeries?' · Pérdidas de la serie '+d.losses:''));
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
    session=validate({mode:$('mode').value,machine:$('machine').value,hist:[],rules:RULES,
      startedAt:stamp(),threshold:preference,neuralActive:$('neuralActive').checked});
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
  const computed=replayLab(saved.hist,saved.mode,{neuralActive:saved.neuralActive,threshold:saved.threshold,d5Offsets});
  const {rotorMeasurements,d5Offsets:storedOffsets,...header}=saved;
  return {...header,exportedAt:stamp(),wheelOrder:[...wheelOrder[saved.mode]],
    parameters:{threshold:11,d5Threshold:saved.threshold,d5Offsets,d5Scale:D5_SCALE,
      d5Selection:'desplazamientos_fijos',mode:'sin_limite',displayBank:INITIAL_BANK},
    rows:computed.rows.map(row=>({...row,recordedAt:saved.spinTimes[row.spin-1]??null,
      intervaloRegistroMs:timeBetweenEntries(saved.spinTimes,row.spin-1),rotor:describeRotor(rotorMeasurements[row.spin-1])})),
    summaries:computed.summaries,pending:computed.pending};
}
const csv=rows=>rows.map(row=>row.map(value=>'"'+String(value??'').replaceAll('"','""')+'"').join(',')).join('\n');
const name='RULETERO_E_V109_LAB_D5_';
function exportJSON(saved){
  download(name+saved.id+'.json',JSON.stringify(exportSession(saved),null,2),'application/json');
}
$('json').onclick=()=>exportJSON(session);
$('csv').onclick=()=>download(name+'numeros.csv',csv([['giro','numero'],...session.hist.map((n,i)=>[i+1,n])]),'text/csv');
$('tech').onclick=()=>download(name+'tecnico.csv',csv([
  ['giro','hora_utc','resultado','docena','paso_docena','D5','paso_D5','estado_D5','ausencia_D5','acierto_teorico_D5','fichas_por_numero','delta_docena','delta_D5','neto_combinado','intervalo_registro_ms'],
  ...result.rows.map(r=>[r.spin,session.spinTimes[r.spin-1],r.actual,
    r.proposals.dozen?.nums.join(' '),r.proposals.dozen?.step,r.proposals.d5?.nums.join(' '),r.proposals.d5?.step,
    r.d5Observation.status,r.d5Observation.streak,r.d5Observation.theoreticalHit,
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
      next=validate({mode:session.mode,machine:session.machine,hist,rules:RULES,source:'CSV importado',neuralActive:session.neuralActive,threshold:session.threshold});
    }
    if(confirm('¿Recalcular este historial en V1.0.9 LAB D5? La sesión actual quedará archivada.')){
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
    const next=validate({...batch,rules:RULES,threshold:session?.threshold??preference,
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
  if(saved)session=validate(saved,{restore:true});
}catch(error){
  text('settingsStatus','Error al recuperar: '+error.message);
  $('start').disabled=true;
}
init();
if('serviceWorker'in navigator&&(location.protocol==='https:'||location.hostname==='localhost')){
  navigator.serviceWorker.register('./sw.js').catch(console.warn);
}
