import {color, pockets, limits, DOZEN_OFFSETS, DOZEN_SCALE, DOZEN_THRESHOLD, wheelOrder} from './motor109.mjs';
import {VERSION, INITIAL_BANK, replayLab} from './lab.mjs?revision=serie-e-109-lab-partida01';
const cls = color;
const $=id=>document.getElementById(id);
const KEY='ruletero-e-v109-lab-session';
const ARCHIVE_KEY=KEY+'-archive';
const RULES=10901;
let session=null,result=null;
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
function validate(raw){
  if(!raw||!Object.hasOwn(wheelOrder,raw.mode)||typeof raw.machine!=='string'||!raw.machine.trim()||
    !Array.isArray(raw.hist)||raw.hist.some(n=>!pockets(raw.mode).includes(n)))throw Error('Respaldo inválido');
  const own=raw.rules===RULES;
  const hasLabTimes=own||raw.rules===10801||raw.rules===10702;
  if(hasLabTimes && Array.isArray(raw.wheelOrder) && raw.wheelOrder.join(',')!==wheelOrder[raw.mode].join(','))
    throw Error('El orden de rueda del respaldo no corresponde a esta revisión');
  const times=hasLabTimes&&Array.isArray(raw.spinTimes)?raw.spinTimes:[];
  return {
    mode:raw.mode,machine:raw.machine.trim(),hist:[...raw.hist],settings:limits,rules:RULES,version:VERSION,threshold:DOZEN_THRESHOLD,
    id:typeof raw.id==='string'?raw.id:(crypto.randomUUID?.() ?? String(Date.now())),
    startedAt:validStamp(raw.startedAt)?raw.startedAt:null,
    spinTimes:raw.hist.map((_,i)=>validStamp(times[i])?times[i]:null),
    corrections:hasLabTimes&&Array.isArray(raw.corrections)?raw.corrections:[],
    source:own?raw.source??'captura_lab':(raw.version??'registro_importado'),
  };
}
function init(){
  $('setup').hidden=!!session;$('work').hidden=!session;
  if(!session)return;
  const numbers=pockets(session.mode);
  const keys=[];
  for(const n of numbers){
    const button=node('button',n,cls(n));
    if(n==='0'&&session.mode==='EU')button.style.gridColumn='span 3';
    if(n==='00')button.style.gridColumn='span 2';
    button.dataset.number=n;
    button.onclick=()=>{
      session.hist.push(n);session.spinTimes.push(stamp());render();
    };
    keys.push(button);
  }
  put('keys',keys);render();
}
function render(){
  result=replayLab(session.hist,session.mode);
  const {summaries:s,rows,pending}=result;
  const {dozen}=pending.proposals;
  renderHistory();renderChips();
  $('undo').disabled=!session.hist.length;
  const next=dozen?.exposure??0;
  text('pendingList',next?'Próximo giro · Total: '+next+' fichas':'Próximo giro · Pasar');
  text('activeSteps',dozen
    ? 'Docena partida · Paso '+dozen.step+'/'+DOZEN_SCALE.length+' · Referencia '+dozen.reference
    : 'Docena partida sin propuesta');
  const metrics=[['Caja simulada',INITIAL_BANK+s.combined.net],['Neto',s.combined.net],['Giros',rows.length],['Exposición',next]];
  put('ledger',metrics.map(([label,value])=>{
    const item=node('div','');item.append(node('b',value),node('small',label));return item;
  }));
  text('engines',session.machine+' · '+session.mode+' · Exposición ejecutada '+s.combined.exposure+
    ' · Capital mínimo '+s.combined.capitalRequired+' · Retroceso '+s.combined.maxDrawdown+
    ' · Agotes '+s.dozen.exhaustions);
  const last=rows.at(-1);
  text('ops',last?[
    'Giro '+last.spin+' · salió '+last.actual,
    'Δ docena '+last.delta.dozen,
    last.exhausted.dozen?'Docena agotada':'',
  ].filter(Boolean).join(' · '):'');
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
    chip.title='Pleno '+number+' · Docena '+stake.dozen;
    return chip;
  }));
}
window.addEventListener('resize',renderChips);
if(typeof ResizeObserver!=='undefined')new ResizeObserver(renderChips).observe($('tableboard'));
$('start').onclick=()=>{
  try{
    session=validate({mode:$('mode').value,machine:$('machine').value,hist:[],rules:RULES,startedAt:stamp()});
    init();
  }catch(error){alert(error.message);}
};
$('undo').onclick=()=>{
  if(!session.hist.length)return;
  session.corrections.push({spin:session.hist.length,removed:session.hist.pop(),
    recordedAt:session.spinTimes.pop(),correctedAt:stamp()});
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
  const computed=replayLab(saved.hist,saved.mode);
  return {...saved,exportedAt:stamp(),wheelOrder:[...wheelOrder[saved.mode]],
    parameters:{threshold:DOZEN_THRESHOLD,dozenOffsets:DOZEN_OFFSETS,dozenScale:DOZEN_SCALE,
      mode:'sin_limite',displayBank:INITIAL_BANK},
    rows:computed.rows.map(row=>({...row,recordedAt:saved.spinTimes[row.spin-1]??null})),
    summaries:computed.summaries,pending:computed.pending};
}
const csv=rows=>rows.map(row=>row.map(value=>'"'+String(value??'').replaceAll('"','""')+'"').join(',')).join('\n');
const name='RULETERO_E_V109_LAB_';
function exportJSON(saved){
  download(name+saved.id+'.json',JSON.stringify(exportSession(saved),null,2),'application/json');
}
$('json').onclick=()=>exportJSON(session);
$('csv').onclick=()=>download(name+'numeros.csv',csv([['giro','numero'],...session.hist.map((n,i)=>[i+1,n])]),'text/csv');
$('tech').onclick=()=>download(name+'tecnico.csv',csv([
  ['giro','hora_utc','resultado','referencia_docena','docena','paso_docena','fichas_por_numero','delta_docena','neto_docena'],
  ...result.rows.map(r=>[r.spin,session.spinTimes[r.spin-1],r.actual,
    r.proposals.dozen?.reference,r.proposals.dozen?.nums.join(' '),r.proposals.dozen?.step,
    JSON.stringify(r.stakes),r.delta.dozen,r.balances.dozen]),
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
      next=validate({mode:session.mode,machine:session.machine,hist,rules:RULES,source:'CSV importado'});
    }
    if(confirm('¿Recalcular este historial en V1.0.9 LAB? La sesión actual quedará archivada.')){
      archive(session);session=next;init();
    }
  }catch(error){alert(error.message);}
  finally{$('file').value='';}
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
renderArchives();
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
