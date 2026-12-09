/* ORACLE 5D — 24+ external AI market-consensus adapter.
   Browser-only; never routes to paid endpoints. API keys are stored in this browser only.
   Each slot must be a distinct provider+model. No synthetic/fallback AI votes are generated. */
(function(){
'use strict';
const STORE='o5d.ai24.config.v2';
const LEGACY_STORE='o5d.ai12.config.v1';
const KEYS='o5d.ai12.keys.v1';
const RESULTS=new Map();
const HISTORY_KEY='o5d.ai24.history.v1';
const HISTORY_LIMIT=12000;
const read=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))||d}catch(e){return d}};
let history=read(HISTORY_KEY,[]);if(!Array.isArray(history))history=[];
function saveHistory(){try{localStorage.setItem(HISTORY_KEY,JSON.stringify(history.slice(-HISTORY_LIMIT)));}catch(e){/* quota: keep current session functional */}}
function marketOutcome(key,home,away){const total=home+away;switch(key){case'H':return home>away?1:0;case'D':return home===away?1:0;case'A':return away>home?1:0;case'1X':return home>=away?1:0;case'12':return home!==away?1:0;case'X2':return away>=home?1:0;case'O0.5':return total>0?1:0;case'U0.5':return total===0?1:0;case'O1.5':return total>1?1:0;case'U1.5':return total<2?1:0;case'O2.5':return total>2?1:0;case'U2.5':return total<3?1:0;case'O3.5':return total>3?1:0;case'U3.5':return total<4?1:0;case'O4.5':return total>4?1:0;case'U4.5':return total<5?1:0;case'BttsY':return home>0&&away>0?1:0;case'BttsN':return home===0||away===0?1:0;default:return null;}}
function reconcileAIHistory(matches){let changed=false;(matches||[]).forEach(m=>{if(!m||m.state!=='post')return;const h=Number(m.home&&m.home.score),a=Number(m.away&&m.away.score);if(!Number.isFinite(h)||!Number.isFinite(a))return;history.forEach(row=>{if(row.matchId!==String(m.id)||row.outcome!==null)return;const outcome=marketOutcome(row.marketKey,h,a);if(outcome===null)return;row.outcome=outcome;row.settledAt=new Date().toISOString();row.finalScore=h+'-'+a;changed=true;});});if(changed)saveHistory();}
function archiveAIResponses(m,out,markets,at){const kickoff=Date.parse(m.kickoff||m.date||'');if(!Number.isFinite(kickoff)||kickoff<=Date.now()||m.state!=='pre')return 0;let added=0;out.filter(x=>x.ok).forEach(x=>x.predictions.forEach(p=>{if(!Number.isFinite(p.probability))return;const id=[m.id,x.provider,x.model,p.key].join('|');if(history.some(row=>row.id===id))return;history.push({id,matchId:String(m.id),match:(m.home&&m.home.name||'?')+' v '+(m.away&&m.away.name||'?'),league:m.league||'N/A',kickoff:new Date(kickoff).toISOString(),forecastAt:at,provider:x.provider,model:x.model,marketKey:p.key,market:(markets.find(z=>z.key===p.key)||{}).market||p.key,selection:(markets.find(z=>z.key===p.key)||{}).selection||p.key,probability:p.probability,outcome:null});added++;}));if(added)saveHistory();return added;}
function aiModelStats(){const by={};history.filter(x=>x.outcome===0||x.outcome===1).forEach(x=>{const k=x.provider+'|'+x.model;const v=by[k]||(by[k]={provider:x.provider,model:x.model,n:0,hits:0,brier:0,logLoss:0,probability:0,calibration:Array.from({length:5},()=>({n:0,p:0,h:0}))});const p=Math.min(1-1e-9,Math.max(1e-9,x.probability)),y=x.outcome;v.n++;v.hits+=y;v.brier+=(p-y)**2;v.logLoss+=-(y*Math.log(p)+(1-y)*Math.log(1-p));v.probability+=p;const b=Math.min(4,Math.floor(p*5));v.calibration[b].n++;v.calibration[b].p+=p;v.calibration[b].h+=y;});return Object.values(by).map(v=>({...v,brier:v.brier/v.n,logLoss:v.logLoss/v.n,hitRate:v.hits/v.n,meanP:v.probability/v.n})).sort((a,b)=>a.brier-b.brier);}
const PROVIDERS={
 gemini:{label:'Google Gemini API',url:'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',keyMode:'query'},
 groq:{label:'Groq',url:'https://api.groq.com/openai/v1/chat/completions',keyMode:'bearer'},
 openrouter:{label:'OpenRouter',url:'https://openrouter.ai/api/v1/chat/completions',keyMode:'bearer'},
 nvidia:{label:'NVIDIA NIM',url:'https://integrate.api.nvidia.com/v1/chat/completions',keyMode:'bearer'}
};
const DEFAULTS=Array.from({length:24},(_,i)=>({provider:['gemini','groq','openrouter','nvidia'][i%4],model:''}));
let config=read(STORE,null),keys=read(KEYS,{});
if(!Array.isArray(config)){const old=read(LEGACY_STORE,null);config=Array.isArray(old)?old.slice():DEFAULTS.slice();}
if(config.length<24)config=config.concat(DEFAULTS.slice(config.length,24));config=config.slice(0,48);
const escAI=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const save=()=>{localStorage.setItem(STORE,JSON.stringify(config));localStorage.setItem(KEYS,JSON.stringify(keys));};
const providers=()=>Object.keys(PROVIDERS);
function collectConfig(){
 [...document.querySelectorAll('[data-ai-key]')].forEach(el=>{if(el.value.trim())keys[el.dataset.aiKey]=el.value.trim();});
 for(let i=0;i<config.length;i++){const p=document.getElementById('ai12-provider-'+i),m=document.getElementById('ai12-model-'+i);if(p&&m)config[i]={provider:p.value,model:m.value.trim()};}
}
function refreshPanel(){const panel=document.querySelector('.ai24-root');if(panel)panel.outerHTML=renderAIConsensusPanel();}
window.saveAI24Config=function(){collectConfig();save();refreshPanel();if(typeof toast==='function')toast('24+ model configuration saved in this browser.');};
window.addAI24Model=function(){collectConfig();if(config.length>=48){if(typeof toast==='function')toast('Maximum of 48 model slots reached.');return;}config.push({provider:providers()[config.length%providers().length],model:''});save();refreshPanel();};
function modelReady(){
 const seen=new Set(),active=[];
 config.forEach((x,index)=>{if(!x||!PROVIDERS[x.provider]||!String(x.model||'').trim()||!keys[x.provider])return;const id=x.provider+'|'+String(x.model).trim().toLowerCase();if(seen.has(id))return;seen.add(id);active.push({...x,index});});
 return {active,unique:seen.size,ready:active.length>=24};
}
window.renderAIConsensusPanel=function(){
 const state=modelReady();
 return '<h2 class="sec">24+ MODEL EXTERNAL AI CONSENSUS</h2>'
 +'<div class="glass panel ai12-panel ai24-root"><p class="note">Connect at least 24 distinct model IDs through free-tier API access. ORACLE sends each match and its available market definitions to every configured unique model, validates each probability output, then calculates consensus only from genuine successful responses. This static site cannot provide API access or free quotas on a provider’s behalf.</p>'
 +'<div class="ai12-warning"><b>$0-ONLY SAFETY:</b> use provider accounts with a genuinely available free allowance and disable billing/auto top-ups where possible. Quotas, model access and CORS support can change. ORACLE never silently falls back to paid plans.</div>'
 +'<div class="grid2 ai12-keys">'+providers().map(k=>'<label><span>'+PROVIDERS[k].label+' API key</span><input data-ai-key="'+k+'" type="password" autocomplete="off" placeholder="'+(keys[k]?'Key saved in this browser':'Paste free-tier key')+'" value=""></label>').join('')+'</div>'
 +'<div class="ai12-slots">'+config.map((x,i)=>'<div class="ai12-slot"><b>MODEL '+String(i+1).padStart(2,'0')+'</b><select id="ai12-provider-'+i+'">'+providers().map(p=>'<option value="'+p+'" '+(x.provider===p?'selected':'')+'>'+PROVIDERS[p].label+'</option>').join('')+'</select><input id="ai12-model-'+i+'" value="'+escAI(x.model)+'" placeholder="Exact model ID from provider documentation"></div>').join('')+'</div>'
 +'<div class="ai12-footer"><span class="tag '+(state.ready?'gr':'')+'">'+state.unique+'/24 minimum unique models · '+config.length+' slots</span><button class="btn" onclick="addAI24Model()">+ ADD MODEL SLOT</button><button class="btn" onclick="saveAI24Config()">SAVE 24+ MODEL CONFIG</button></div>'
 +'<p class="note">At least 24 distinct provider/model IDs with configured keys are required. You may configure up to 48 slots. Duplicate provider/model entries are ignored. Keys remain in this browser’s local storage and are not committed to GitHub; anyone with access to this browser profile may inspect them. Never enter a paid-only key or enable billing.</p></div>';
};
function marketDefs(mk){
 return mk.filter(x=>!String(x.key).startsWith('CS')).map(x=>({key:x.key,selection:x.sel,market:x.label,statisticalProbability:Number(x.p)}));
}
function extractJSON(text){
 let s=String(text||'').trim().replace(/^\u0060\u0060\u0060(?:json)?/i,'').replace(/\u0060\u0060\u0060$/,'').trim();
 const i=s.indexOf('{'),j=s.lastIndexOf('}');if(i<0||j<=i)throw Error('No JSON object returned');
 return JSON.parse(s.slice(i,j+1));
}
async function requestModel(slot,prompt){
 const provider=PROVIDERS[slot.provider],key=keys[slot.provider];
 if(!provider||!key||!slot.model)throw Error('Missing provider key or model ID');
 const url=provider.keyMode==='query'?provider.url+'?key='+encodeURIComponent(key):provider.url;
 const headers={'Content-Type':'application/json'};
 if(provider.keyMode==='bearer')headers.Authorization='Bearer '+key;
 if(slot.provider==='openrouter'){headers['HTTP-Referer']='https://abdouroblehdirir-cpu.github.io/oracle/';headers['X-Title']='ORACLE 5D';}
 const response=await fetch(url,{method:'POST',headers,body:JSON.stringify({model:slot.model,temperature:0.1,max_tokens:1600,messages:[{role:'system',content:'You are an independent football probability analyst. Return only valid JSON. Do not claim certainty. Do not invent current team news or external statistics. Treat supplied statistical probabilities as context, not ground truth.'},{role:'user',content:prompt}]})});
 if(!response.ok)throw Error('HTTP '+response.status+' (check model access, free quota and CORS)');
 const data=await response.json(),content=data.choices&&data.choices[0]&&data.choices[0].message&&data.choices[0].message.content;
 const parsed=extractJSON(content);
 if(!Array.isArray(parsed.predictions))throw Error('Invalid predictions array');
 return parsed.predictions;
}
async function runLimited(tasks,limit){const results=new Array(tasks.length);let cursor=0;const workers=Array.from({length:Math.min(limit,tasks.length)},async()=>{while(cursor<tasks.length){const i=cursor++;results[i]=await tasks[i]();}});await Promise.all(workers);return results;}
function promptFor(m,markets){
 return 'Analyze this football fixture using only the supplied information. Return JSON exactly as {"predictions":[{"key":"market key","probability":0.0,"reason":"brief evidence-based reason"}]}. Provide one probability from 0 to 1 for every supplied market key, preserving each key exactly. Do not fabricate injuries, form, xG, odds, news, or live data; if the information is insufficient, set probability to null and explain. Fixture: '+m.home.name+' vs '+m.away.name+'. Competition: '+m.leagueName+'. Kickoff: '+(m.kickoff&&m.kickoff.toISOString?m.kickoff.toISOString():'unverified')+'. Status: '+m.state+'. Scores if present: '+m.home.score+'-'+m.away.score+'. Current quantitative market estimates: '+JSON.stringify(markets)+'. Distinguish market probability from certainty. Return JSON only.';
}
window.runAI24ForMatch=async function(mid){
 const m=typeof S!=='undefined'?S.byId[mid]:null,mk=typeof S!=='undefined'?S.markets[mid]:null;
 if(!m||!mk){toast('Match markets are not available.');return;}
 const state=modelReady();
 if(!state.ready){toast('Configure at least 24 distinct models and the required free-tier provider keys first.');return;}
 const button=document.getElementById('ai12-run-'+mid);if(button){button.disabled=true;button.textContent='RUNNING 24+ MODELS…';}
 const markets=marketDefs(mk),prompt=promptFor(m,markets);
 const tasks=state.active.map((slot)=>async()=>{const i=slot.index;
  try{
   const rows=await requestModel(slot,prompt),byKey=new Map(rows.map(x=>[String(x.key),x]));
   const clean=markets.map(x=>{const r=byKey.get(x.key),raw=r&&r.probability,v=Number(raw);return {key:x.key,probability:raw!==null&&raw!==undefined&&raw!==''&&Number.isFinite(v)&&v>=0&&v<=1?v:null,reason:String(r&&r.reason||'').slice(0,240)};});
   if(clean.some(x=>x.probability===null))throw Error('One or more market probabilities missing/invalid');
   return {slot:i+1,provider:slot.provider,model:slot.model,ok:true,predictions:clean};
  }catch(e){return {slot:i+1,provider:slot.provider,model:slot.model,ok:false,error:String(e.message||e)};}
 });
 const at=new Date().toISOString(),out=await runLimited(tasks,4),archived=archiveAIResponses(m,out,markets,at);RESULTS.set(String(mid),{at,out,markets,configured:state.active.length,archived});
 if(button){button.disabled=false;button.textContent='RERUN 24+ AI MODELS';}
 const target=document.getElementById('ai12-results-'+mid);if(target)target.innerHTML=renderResults(mid);
};

function renderAIHistoryBackupTools(){
 return '<div class="ai24-backup"><h5 class="sub">AI HISTORY BACKUP & TRANSFER</h5><p class="note">Export prospectively archived model-market records to JSON, or merge a backup from another browser. API keys and model configuration are never included. Imported files are user-supplied records and are not independently verified.</p><div class="ai12-footer"><button class="btn" type="button" onclick="exportAI24History()">EXPORT HISTORY JSON</button><label class="btn" for="ai24-history-import">IMPORT / MERGE JSON</label><input id="ai24-history-import" type="file" accept="application/json,.json" style="display:none" onchange="importAI24History(this)"><span class="tag">'+history.length+' / '+HISTORY_LIMIT+' records stored</span></div></div>';
}
window.exportAI24History=function(){
 const payload={schema:'oracle-ai-model-history',version:1,exportedAt:new Date().toISOString(),records:history.slice(-HISTORY_LIMIT)};
 const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='oracle-ai-model-history-'+new Date().toISOString().slice(0,10)+'.json';
 document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 if(typeof toast==='function')toast('AI history backup exported. API keys were not included.');
};
window.importAI24History=function(input){
 const file=input&&input.files&&input.files[0];if(!file)return;
 if(file.size>8*1024*1024){if(typeof toast==='function')toast('Import rejected: file exceeds the 8 MB limit.');input.value='';return;}
 const reader=new FileReader();
 reader.onload=function(){
  try{
   const data=JSON.parse(String(reader.result||''));
   if(!data||data.schema!=='oracle-ai-model-history'||data.version!==1||!Array.isArray(data.records))throw new Error('Unsupported ORACLE history backup format.');
   const valid=data.records.filter(r=>r&&typeof r==='object'&&typeof r.id==='string'&&r.id.length>0&&r.id.length<700&&typeof r.matchId==='string'&&typeof r.provider==='string'&&r.provider.length<80&&typeof r.model==='string'&&r.model.length<300&&typeof r.marketKey==='string'&&r.marketKey.length<80&&Number.isFinite(r.probability)&&r.probability>=0&&r.probability<=1&&(r.outcome===null||r.outcome===0||r.outcome===1)&&typeof r.kickoff==='string'&&typeof r.forecastAt==='string');
   if(!valid.length&&data.records.length)throw new Error('No valid model-history records were found.');
   const seen=new Set(history.map(r=>r.id));let added=0;
   valid.forEach(r=>{if(seen.has(r.id))return;seen.add(r.id);history.push({...r,importedBackup:true});added++;});
   history=history.slice(-HISTORY_LIMIT);saveHistory();
   if(typeof toast==='function')toast('Imported '+added+' new records; '+(data.records.length-valid.length)+' invalid records skipped. Existing records were not overwritten.');
   const root=document.querySelector('.ai24-root');if(root)root.outerHTML=renderAIConsensusPanel();
   document.querySelectorAll('[id^="ai12-results-"]').forEach(el=>{const mid=el.id.slice('ai12-results-'.length);el.innerHTML=renderResults(mid);});
  }catch(e){if(typeof toast==='function')toast('History import failed: '+String(e.message||e));}
  input.value='';
 };
 reader.onerror=function(){if(typeof toast==='function')toast('Could not read the selected backup file.');input.value='';};
 reader.readAsText(file);
};
function aiMarketStats(){
 const by={};
 history.filter(x=>(x.outcome===0||x.outcome===1)&&typeof x.marketKey==='string').forEach(x=>{
  const k=x.provider+'|'+x.model+'|'+x.marketKey;
  const v=by[k]||(by[k]={provider:x.provider,model:x.model,market:x.market||x.marketKey,marketKey:x.marketKey,n:0,hits:0,brier:0,logLoss:0,probability:0,calibration:Array.from({length:5},()=>({n:0,p:0,h:0}))});
  const p=Math.min(1-1e-9,Math.max(1e-9,x.probability)),y=x.outcome;
  v.n++;v.hits+=y;v.brier+=(p-y)**2;v.logLoss+=-(y*Math.log(p)+(1-y)*Math.log(1-p));v.probability+=p;
  const b=Math.min(4,Math.floor(p*5));v.calibration[b].n++;v.calibration[b].p+=p;v.calibration[b].h+=y;
 });
 return Object.values(by).map(v=>({...v,brier:v.brier/v.n,logLoss:v.logLoss/v.n,hitRate:v.hits/v.n,meanP:v.probability/v.n})).sort((a,b)=>a.market.localeCompare(b.market)||a.brier-b.brier);
}
function aiTrustedMarketRankings(){
 const by={};
 history.filter(x=>x.importedBackup!==true&&(x.outcome===0||x.outcome===1)&&typeof x.marketKey==='string'&&typeof x.matchId==='string').forEach(x=>{
  const k=x.marketKey+'|'+x.provider+'|'+x.model;
  const v=by[k]||(by[k]={market:x.market||x.marketKey,marketKey:x.marketKey,provider:x.provider,model:x.model,n:0,fixtures:new Set(),brier:0,logLoss:0,hits:0,probability:0});
  const p=Math.min(1-1e-9,Math.max(1e-9,x.probability)),y=x.outcome;
  v.n++;v.fixtures.add(x.matchId);v.brier+=(p-y)**2;v.logLoss+=-(y*Math.log(p)+(1-y)*Math.log(1-p));v.hits+=y;v.probability+=p;
 });
 return Object.values(by).map(v=>({...v,fixtures:v.fixtures.size,brier:v.brier/v.n,logLoss:v.logLoss/v.n,hitRate:v.hits/v.n,meanP:v.probability/v.n,status:v.fixtures>=100?'QUALIFIED CANDIDATE':v.fixtures>=30?'PROVISIONAL — NOT SELECTABLE':'INSUFFICIENT SAMPLE'}));
}
function renderAIModelSelection(){
 const rows=aiTrustedMarketRankings();
 const markets=[...new Set(rows.map(x=>x.marketKey))].sort();
 const ranked=markets.map(key=>({key,items:rows.filter(x=>x.marketKey===key).sort((a,b)=>a.brier-b.brier)}));
 const cards=ranked.map(group=>{
  const eligible=group.items.filter(x=>x.fixtures>=100);
  const provisional=group.items.filter(x=>x.fixtures>=30&&x.fixtures<100);
  const winner=eligible[0];
  const row=x=>'<tr><td>'+escAI(x.provider)+'<br>'+escAI(x.model)+'</td><td>'+x.fixtures+'</td><td>'+x.brier.toFixed(3)+'</td><td>'+x.logLoss.toFixed(3)+'</td><td>'+(x.hitRate*100).toFixed(1)+'%</td><td>'+(x.meanP*100).toFixed(1)+'%</td><td>'+x.status+'</td></tr>';
  return '<details class="ai24-calibration"><summary>'+escAI(group.items[0].market)+' · '+(winner?'qualified candidate: '+escAI(winner.model):'no qualified model yet')+' · '+group.items.length+' model(s)</summary><div style="overflow-x:auto"><table class="tbl"><tr><th>Provider / model</th><th>Unique fixtures</th><th>Brier ↓</th><th>Log loss ↓</th><th>Hit rate</th><th>Mean p</th><th>Decision</th></tr>'+group.items.filter(x=>x.fixtures>=30).map(row).join('')+'</table></div><p class="note">'+(winner?'Current eligible leader by lowest Brier score; this is a research candidate, not an automatic betting instruction.':'No model has reached 100 distinct settled fixtures for this market. '+(provisional.length?'Provisional models are shown but excluded from selection.':'Models below 30 fixtures are withheld from ranking.'))+'</p></details>';
 }).join('');
 return '<h5 class="sub">MARKET-LEVEL MODEL RANKING & SELECTION</h5><p class="note">Only native browser-origin records are considered here. Imported backup rows are excluded because ORACLE cannot independently authenticate their provenance. Models are ranked only within the same exact market key. Fewer than 30 distinct fixtures: excluded. 30–99: provisional watchlist only. At least 100 distinct settled fixtures: eligible research candidate, ordered by Brier score. This is not proof of future edge; models may still differ in forecast coverage, and observations can be correlated.</p>'+(cards||'<p class="note">No settled native model-market history is available for ranking yet. Archive forecasts before kickoff and revisit after verified final scores.</p>');
}
function aiWalkForwardStats(){
 const native=history.filter(x=>x.importedBackup!==true&&(x.outcome===0||x.outcome===1)&&typeof x.marketKey==='string'&&typeof x.matchId==='string');
 const baselineByMarket={};
 native.forEach(x=>{
  const kickoff=Date.parse(x.kickoff||''),forecast=Date.parse(x.forecastAt||'');
  if(!Number.isFinite(kickoff)||!Number.isFinite(forecast)||forecast>=kickoff)return;
  const market=baselineByMarket[x.marketKey]||(baselineByMarket[x.marketKey]=new Map());
  if(!market.has(x.matchId))market.set(x.matchId,{matchId:x.matchId,kickoff,outcome:x.outcome});
 });
 const groups={};
 native.forEach(x=>{
  const kickoff=Date.parse(x.kickoff||''),forecast=Date.parse(x.forecastAt||'');
  if(!Number.isFinite(kickoff)||!Number.isFinite(forecast)||forecast>=kickoff)return;
  const key=x.marketKey+'|'+x.provider+'|'+x.model;
  const g=groups[key]||(groups[key]={market:x.market||x.marketKey,marketKey:x.marketKey,provider:x.provider,model:x.model,rows:[]});
  if(!g.rows.some(r=>r.matchId===x.matchId))g.rows.push({matchId:x.matchId,kickoff,forecast,probability:x.probability,outcome:x.outcome});
 });
 const output=[];
 Object.values(groups).forEach(g=>{
  g.rows.sort((a,b)=>a.kickoff-b.kickoff||a.forecast-b.forecast);
  const baseline=[...(baselineByMarket[g.marketKey]||new Map()).values()].sort((a,b)=>a.kickoff-b.kickoff);
  let n=0,modelBrier=0,modelLog=0,baseBrier=0,baseLog=0,modelHits=0,baseHits=0,skippedWarmup=0;
  g.rows.forEach(row=>{
   const priorModel=g.rows.filter(r=>r.kickoff<row.kickoff);
   const priorBaseline=baseline.filter(r=>r.kickoff<row.kickoff);
   if(priorModel.length<30||priorBaseline.length<30){skippedWarmup++;return;}
   const prevalence=priorBaseline.reduce((s,r)=>s+r.outcome,0)/priorBaseline.length;
   const p=Math.min(1-1e-9,Math.max(1e-9,row.probability)),bp=Math.min(1-1e-9,Math.max(1e-9,prevalence)),y=row.outcome;
   modelBrier+=(p-y)**2;baseBrier+=(bp-y)**2;
   modelLog+=-(y*Math.log(p)+(1-y)*Math.log(1-p));
   baseLog+=-(y*Math.log(bp)+(1-y)*Math.log(1-bp));
   modelHits+=((p>=0.5?1:0)===y?1:0);baseHits+=((bp>=0.5?1:0)===y?1:0);n++;
  });
  if(n)output.push({market:g.market,marketKey:g.marketKey,provider:g.provider,model:g.model,n,skippedWarmup,modelBrier:modelBrier/n,baseBrier:baseBrier/n,skill:baseBrier>0?1-modelBrier/baseBrier:null,modelLog:modelLog/n,baseLog:baseLog/n,modelHit:modelHits/n,baseHit:baseHits/n});
 });
 return output.sort((a,b)=>(b.n-a.n)||((b.skill??-Infinity)-(a.skill??-Infinity)));
}
function renderAIWalkForward(){
 const rows=aiWalkForwardStats();
 const row=x=>'<tr><td>'+escAI(x.market)+'<br><small>'+escAI(x.provider)+' / '+escAI(x.model)+'</small></td><td>'+x.n+'</td><td>'+x.modelBrier.toFixed(3)+'</td><td>'+x.baseBrier.toFixed(3)+'</td><td>'+(x.skill===null?'N/A':(x.skill*100).toFixed(1)+'%')+'</td><td>'+x.modelLog.toFixed(3)+'</td><td>'+x.baseLog.toFixed(3)+'</td><td>'+(x.modelHit*100).toFixed(1)+'%</td><td>'+(x.baseHit*100).toFixed(1)+'%</td></tr>';
 return '<h5 class="sub">CHRONOLOGICAL WALK-FORWARD BACKTEST</h5><p class="note">Strict prequential test: each forecast is scored only against earlier settled fixtures. The baseline is the historical hit-rate for that exact market, calculated only from distinct earlier fixtures. At least 30 earlier settled model fixtures and 30 earlier baseline fixtures are required before a test observation is admitted. Same-kickoff fixtures are never used to train one another. Imported backups, invalid timestamps and forecasts made at/after kickoff are excluded.</p>'+(rows.length?'<div style="overflow-x:auto"><table class="tbl"><tr><th>Market / model</th><th>Test n</th><th>Model Brier ↓</th><th>Baseline Brier ↓</th><th>Brier skill ↑</th><th>Model log loss ↓</th><th>Baseline log loss ↓</th><th>Model hit rate</th><th>Baseline hit rate</th></tr>'+rows.map(row).join('')+'</table></div><p class="note">Positive Brier skill means lower Brier loss than the expanding historical-prevalence baseline on eligible test fixtures; negative means worse. This is not a guarantee of future edge. Test observations may remain statistically dependent. This is forecast evaluation, not a fitted retraining system.</p>':'<p class="note">Not enough chronological native history yet. Reporting begins only after each model-market series and its market baseline have at least 30 earlier distinct settled fixtures before a later forecast can be tested. Imported history is deliberately excluded.</p>');
}
function renderModelPerformance(){
 const stats=aiModelStats();
 if(!stats.length)return '<h5 class="sub">HISTORICAL MODEL PERFORMANCE</h5><p class="note">No settled, prospectively archived AI model predictions yet. Run models before kickoff, then revisit after ESPN marks the fixture final.</p>'+renderAIHistoryBackupTools();
 const sampleLabel=n=>n<30?'VERY SMALL SAMPLE':n<100?'PRELIMINARY SAMPLE':'LARGER SAMPLE — STILL MONITOR';
 const rows=stats.map(v=>'<tr><td>'+escAI(v.provider)+'<br>'+escAI(v.model)+'<br><small class="note">'+sampleLabel(v.n)+'</small></td><td>'+v.n+'</td><td>'+v.brier.toFixed(3)+'</td><td>'+v.logLoss.toFixed(3)+'</td><td>'+(v.hitRate*100).toFixed(1)+'%</td><td>'+(v.meanP*100).toFixed(1)+'%</td></tr>').join('');
 const calibration=stats.map(v=>{
  const bins=v.calibration.map((b,i)=>({range:(i*20)+'–'+((i+1)*20)+'%',n:b.n,p:b.n?b.p/b.n:null,h:b.n?b.h/b.n:null})).filter(b=>b.n>0);
  const binRows=bins.map(b=>'<tr><td>'+b.range+'</td><td>'+b.n+'</td><td>'+(b.p*100).toFixed(1)+'%</td><td>'+(b.h*100).toFixed(1)+'%</td><td>'+(b.n<20?'SPARSE':'—')+'</td></tr>').join('');
  return '<details class="ai24-calibration"><summary>'+escAI(v.provider)+' · '+escAI(v.model)+' — '+v.n+' settled observations</summary><div style="overflow-x:auto"><table class="tbl"><tr><th>Predicted band</th><th>n</th><th>Mean predicted</th><th>Observed hit rate</th><th>Sample flag</th></tr>'+binRows+'</table></div></details>';
 }).join('');
 const marketStats=aiMarketStats();
 const marketRows=marketStats.map(v=>'<tr><td>'+escAI(v.market)+'<br><small>'+escAI(v.marketKey)+'</small></td><td>'+escAI(v.provider)+'<br>'+escAI(v.model)+'</td><td>'+v.n+'</td><td>'+v.brier.toFixed(3)+'</td><td>'+v.logLoss.toFixed(3)+'</td><td>'+(v.hitRate*100).toFixed(1)+'%</td><td>'+(v.meanP*100).toFixed(1)+'%</td><td>'+(v.n<30?'VERY SMALL':v.n<100?'PRELIMINARY':'LARGER — MONITOR')+'</td></tr>').join('');
 const marketCalibration=marketStats.map(v=>{
  const bins=v.calibration.map((b,i)=>({range:(i*20)+'–'+((i+1)*20)+'%',n:b.n,p:b.n?b.p/b.n:null,h:b.n?b.h/b.n:null})).filter(b=>b.n>0);
  const rows=bins.map(b=>'<tr><td>'+b.range+'</td><td>'+b.n+'</td><td>'+(b.p*100).toFixed(1)+'%</td><td>'+(b.h*100).toFixed(1)+'%</td><td>'+(b.n<20?'SPARSE':'—')+'</td></tr>').join('');
  return '<details class="ai24-calibration"><summary>'+escAI(v.market)+' · '+escAI(v.provider)+' / '+escAI(v.model)+' — n='+v.n+'</summary><div style="overflow-x:auto"><table class="tbl"><tr><th>Predicted band</th><th>n</th><th>Mean predicted</th><th>Observed hit rate</th><th>Flag</th></tr>'+rows+'</table></div></details>';
 }).join('');
 return renderAIHistoryBackupTools()+'<h5 class="sub">HISTORICAL MODEL PERFORMANCE</h5><p class="note">Prospectively archived individual model forecasts, scored only after a completed ESPN result is available. Lower Brier/log loss is better. Sample bands: under 30 = very small; 30–99 = preliminary; 100+ = larger, not automatically reliable. Calibration pools binary outcomes across supported markets, so interpret it as a broad diagnostic rather than a market-specific guarantee. Rows from the same fixture are correlated.</p><div style="overflow-x:auto"><table class="tbl"><tr><th>Provider / model</th><th>n</th><th>Brier ↓</th><th>Log loss ↓</th><th>Hit rate</th><th>Mean p</th></tr>'+rows+'</table></div><h5 class="sub">MODEL CONFIDENCE CALIBRATION</h5><p class="note">Each band compares average forecast probability with observed hit rate. Sparse bins contain fewer than 20 settled observations; empty bins are omitted.</p>'+calibration
 +'<h5 class="sub">MARKET-BY-MARKET MODEL PERFORMANCE</h5><p class="note">Each row is one model × market combination. Metrics use settled prospective records for that exact market. Models may have different fixture coverage; comparisons are descriptive, not controlled head-to-head trials.</p><div style="overflow-x:auto"><table class="tbl"><tr><th>Market</th><th>Model</th><th>n</th><th>Brier ↓</th><th>Log loss ↓</th><th>Hit rate</th><th>Mean p</th><th>Sample</th></tr>'+marketRows+'</table></div><h5 class="sub">MARKET-SPECIFIC CALIBRATION</h5>'+marketCalibration+renderAIWalkForward()+renderAIModelSelection();
}
function renderResults(mid){
 if(typeof S!=='undefined')reconcileAIHistory(S.matches||[]);const result=RESULTS.get(String(mid));if(!result)return '<p class="note">No external AI run has been performed for this match in this browser session.</p>';
 const good=result.out.filter(x=>x.ok),required=result.configured||result.out.length,complete=good.length>=24&&good.length===required;
 const summary=result.markets.map(m=>{
  const vals=good.map(g=>g.predictions.find(p=>p.key===m.key)).filter(Boolean).map(x=>x.probability);
  const avg=vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null;
  const sorted=vals.slice().sort((a,b)=>a-b),median=sorted.length?(sorted.length%2?sorted[(sorted.length-1)/2]:(sorted[sorted.length/2-1]+sorted[sorted.length/2])/2):null;
  return '<tr><td>'+escAI(m.market||m.key)+'</td><td>'+escAI(m.selection)+'</td><td>'+(avg==null?'—':(avg*100).toFixed(1)+'%')+'</td><td>'+(median==null?'—':(median*100).toFixed(1)+'%')+'</td><td>'+vals.length+'/'+required+'</td></tr>';
 }).join('');
 return '<div class="ai12-summary"><b>'+good.length+'/'+required+' valid independent model responses</b><span class="tag '+(complete?'gr':'')+'">'+(complete?'FULL 24+ MODEL CONSENSUS':'INCOMPLETE — 24+ VALID RESPONSES REQUIRED')+'</span></div>'
 +'<div style="overflow-x:auto"><table class="tbl"><tr><th>Market</th><th>Selection</th><th>Mean</th><th>Median</th><th>Votes</th></tr>'+summary+'</table></div>'
 +'<div class="ai12-slots ai12-output">'+result.out.map(x=>'<div class="ai12-slot"><b>MODEL '+x.slot+' · '+escAI(x.provider)+'</b><span>'+escAI(x.model||'Not configured')+'</span><span class="'+(x.ok?'hit':'miss')+'">'+(x.ok?'VALID RESPONSE':'UNAVAILABLE')+'</span><small class="note">'+escAI(x.ok?'All markets returned valid probabilities':x.error)+'</small></div>').join('')+'</div>'
 +'<p class="note">Generated '+escAI(result.at)+'. Archived '+(result.archived||0)+' prospective model-market forecasts for later scoring. Mean and median are uncalibrated model opinions, not proven win rates. Failed, duplicate, or invalid responses are excluded. At least 24 distinct valid responses are required; when more than 24 models are configured, every configured unique model must respond for a complete consensus.</p>'+renderModelPerformance();
}
window.renderAIConsensusMatch=function(m,mk){
 if(typeof S!=='undefined')reconcileAIHistory(S.matches||[]);const state=modelReady(),result=RESULTS.get(String(m.id));
 return '<h4 class="sub">24+ MODEL EXTERNAL AI MARKET CONSENSUS</h4><div class="glass panel ai12-panel ai24-root">'
 +'<p class="note">Distinct external AI models · free-tier-only configuration · no synthetic votes. This match’s market-by-market consensus is computed only from valid model responses.</p>'
 +'<div class="ai12-footer"><span class="tag">'+(result?result.out.filter(x=>x.ok).length+'/'+(result.configured||result.out.length)+' responses':state.unique+'/24 minimum configured')+'</span><button class="btn" id="ai12-run-'+escAI(m.id)+'" onclick="runAI24ForMatch(\''+escAI(m.id)+'\')">'+(result?'RERUN 24+ AI MODELS':'RUN 24+ AI MODELS')+'</button></div>'
 +'<div id="ai12-results-'+escAI(m.id)+'">'+renderResults(m.id)+'</div></div>';
};
})();
