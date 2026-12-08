/* ORACLE 5D — 12 external AI market-consensus adapter.
   Browser-only; never routes to paid endpoints. API keys are stored in this browser only.
   Each slot must be a distinct provider+model. No synthetic/fallback AI votes are generated. */
(function(){
'use strict';
const STORE='o5d.ai12.config.v1';
const KEYS='o5d.ai12.keys.v1';
const RESULTS=new Map();
const PROVIDERS={
 gemini:{label:'Google Gemini API',url:'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',keyMode:'query'},
 groq:{label:'Groq',url:'https://api.groq.com/openai/v1/chat/completions',keyMode:'bearer'},
 openrouter:{label:'OpenRouter',url:'https://openrouter.ai/api/v1/chat/completions',keyMode:'bearer'},
 nvidia:{label:'NVIDIA NIM',url:'https://integrate.api.nvidia.com/v1/chat/completions',keyMode:'bearer'}
};
const DEFAULTS=Array.from({length:12},(_,i)=>({provider:['gemini','groq','openrouter','nvidia'][i%4],model:''}));
const read=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))||d}catch(e){return d}};
let config=read(STORE,DEFAULTS),keys=read(KEYS,{});
if(!Array.isArray(config)||config.length!==12)config=DEFAULTS;
const escAI=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const save=()=>{localStorage.setItem(STORE,JSON.stringify(config));localStorage.setItem(KEYS,JSON.stringify(keys));};
const providers=()=>Object.keys(PROVIDERS);
window.saveAI12Config=function(){
 const keyInputs=[...document.querySelectorAll('[data-ai-key]')];
 keyInputs.forEach(el=>{if(el.value.trim())keys[el.dataset.aiKey]=el.value.trim();});
 for(let i=0;i<12;i++){
  const p=document.getElementById('ai12-provider-'+i),m=document.getElementById('ai12-model-'+i);
  if(p&&m)config[i]={provider:p.value,model:m.value.trim()};
 }
 save();const panel=document.querySelector('.ai12-panel');if(panel)panel.outerHTML=renderAIConsensusPanel();if(typeof toast==='function')toast('AI configuration saved in this browser.'); 
};
function modelReady(){
 const active=config.filter(x=>x&&PROVIDERS[x.provider]&&x.model&&keys[x.provider]);
 const unique=new Set(active.map(x=>x.provider+'|'+x.model.toLowerCase()));
 return {active,unique:unique.size,ready:active.length===12&&unique.size===12};
}
window.renderAIConsensusPanel=function(){
 const state=modelReady();
 return '<h2 class="sec">12-ENGINE EXTERNAL AI CONSENSUS</h2>'
 +'<div class="glass panel ai12-panel"><p class="note">Connect 12 distinct model IDs through free-tier API access. ORACLE sends each match and its available market definitions to all 12 configured models, validates their probability output, then calculates a consensus only from genuine successful responses. This static site cannot provide API access or free quotas on a provider’s behalf.</p>'
 +'<div class="ai12-warning"><b>$0-ONLY SAFETY:</b> use provider accounts with a permanent free allowance and disable billing/auto top-ups where available. These providers can change quotas, suspend free access, or reject requests. ORACLE does not fall back to paid plans.</div>'
 +'<div class="grid2 ai12-keys">'+providers().map(k=>'<label><span>'+PROVIDERS[k].label+' API key</span><input data-ai-key="'+k+'" type="password" autocomplete="off" placeholder="'+(keys[k]?'Key saved in this browser':'Paste free-tier key')+'" value=""></label>').join('')+'</div>'
 +'<div class="ai12-slots">'+config.map((x,i)=>'<div class="ai12-slot"><b>MODEL '+String(i+1).padStart(2,'0')+'</b><select id="ai12-provider-'+i+'">'+providers().map(p=>'<option value="'+p+'" '+(x.provider===p?'selected':'')+'>'+PROVIDERS[p].label+'</option>').join('')+'</select><input id="ai12-model-'+i+'" value="'+escAI(x.model)+'" placeholder="Exact model ID from provider docs"></div>').join('')+'</div>'
 +'<div class="ai12-footer"><span class="tag '+(state.ready?'gr':'')+'">'+state.active.length+'/12 configured · '+state.unique+' unique</span><button class="btn" onclick="saveAI12Config()">SAVE FREE-TIER CONFIG</button></div>'
 +'<p class="note">Keys are saved only in this browser’s local storage, not committed to GitHub. Anyone with access to this browser profile can inspect them. Never enter a paid-only key or enable billing. Twelve distinct model IDs are required; duplicate slots do not count.</p></div>';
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
function promptFor(m,markets){
 return 'Analyze this football fixture using only the supplied information. Return JSON exactly as {"predictions":[{"key":"market key","probability":0.0,"reason":"brief evidence-based reason"}]}. Provide one probability from 0 to 1 for every supplied market key, preserving each key exactly. Do not fabricate injuries, form, xG, odds, news, or live data; if the information is insufficient, set probability to null and explain. Fixture: '+m.home.name+' vs '+m.away.name+'. Competition: '+m.leagueName+'. Kickoff: '+(m.kickoff&&m.kickoff.toISOString?m.kickoff.toISOString():'unverified')+'. Status: '+m.state+'. Scores if present: '+m.home.score+'-'+m.away.score+'. Current quantitative market estimates: '+JSON.stringify(markets)+'. Distinguish market probability from certainty. Return JSON only.';
}
window.runAI12ForMatch=async function(mid){
 const m=typeof S!=='undefined'?S.byId[mid]:null,mk=typeof S!=='undefined'?S.markets[mid]:null;
 if(!m||!mk){toast('Match markets are not available.');return;}
 const state=modelReady();
 if(!state.ready){toast('Configure 12 distinct models and all required free-tier provider keys first.');return;}
 const button=document.getElementById('ai12-run-'+mid);if(button){button.disabled=true;button.textContent='RUNNING 12 MODELS…';}
 const markets=marketDefs(mk),prompt=promptFor(m,markets);
 const tasks=config.map(async(slot,i)=>{
  try{
   const rows=await requestModel(slot,prompt),byKey=new Map(rows.map(x=>[String(x.key),x]));
   const clean=markets.map(x=>{const r=byKey.get(x.key),raw=r&&r.probability,v=Number(raw);return {key:x.key,probability:raw!==null&&raw!==undefined&&raw!==''&&Number.isFinite(v)&&v>=0&&v<=1?v:null,reason:String(r&&r.reason||'').slice(0,240)};});
   if(clean.some(x=>x.probability===null))throw Error('One or more market probabilities missing/invalid');
   return {slot:i+1,provider:slot.provider,model:slot.model,ok:true,predictions:clean};
  }catch(e){return {slot:i+1,provider:slot.provider,model:slot.model,ok:false,error:String(e.message||e)};}
 });
 const out=await Promise.all(tasks);RESULTS.set(String(mid),{at:new Date().toISOString(),out,markets});
 if(button){button.disabled=false;button.textContent='RERUN 12 AI MODELS';}
 const target=document.getElementById('ai12-results-'+mid);if(target)target.innerHTML=renderResults(mid);
};
function renderResults(mid){
 const result=RESULTS.get(String(mid));if(!result)return '<p class="note">No external AI run has been performed for this match in this browser session.</p>';
 const good=result.out.filter(x=>x.ok),complete=good.length===12;
 const summary=result.markets.map(m=>{
  const vals=good.map(g=>g.predictions.find(p=>p.key===m.key)).filter(Boolean).map(x=>x.probability);
  const avg=vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null;
  const sorted=vals.slice().sort((a,b)=>a-b),median=sorted.length?(sorted.length%2?sorted[(sorted.length-1)/2]:(sorted[sorted.length/2-1]+sorted[sorted.length/2])/2):null;
  return '<tr><td>'+escAI(m.market||m.key)+'</td><td>'+escAI(m.selection)+'</td><td>'+(avg==null?'—':(avg*100).toFixed(1)+'%')+'</td><td>'+(median==null?'—':(median*100).toFixed(1)+'%')+'</td><td>'+vals.length+'/12</td></tr>';
 }).join('');
 return '<div class="ai12-summary"><b>'+good.length+'/12 valid independent model responses</b><span class="tag '+(complete?'gr':'')+'">'+(complete?'FULL CONSENSUS':'INCOMPLETE — NO 12-MODEL CONSENSUS')+'</span></div>'
 +'<div style="overflow-x:auto"><table class="tbl"><tr><th>Market</th><th>Selection</th><th>Mean</th><th>Median</th><th>Votes</th></tr>'+summary+'</table></div>'
 +'<div class="ai12-slots ai12-output">'+result.out.map(x=>'<div class="ai12-slot"><b>MODEL '+x.slot+' · '+escAI(x.provider)+'</b><span>'+escAI(x.model||'Not configured')+'</span><span class="'+(x.ok?'hit':'miss')+'">'+(x.ok?'VALID RESPONSE':'UNAVAILABLE')+'</span><small class="note">'+escAI(x.ok?'All markets returned valid probabilities':x.error)+'</small></div>').join('')+'</div>'
 +'<p class="note">Generated '+escAI(result.at)+'. Mean and median are uncalibrated model opinions, not proven win rates. Failed, duplicate, or invalid responses are excluded. Consensus is complete only at 12/12.</p>';
}
window.renderAIConsensusMatch=function(m,mk){
 const state=modelReady(),result=RESULTS.get(String(m.id));
 return '<h4 class="sub">12-ENGINE EXTERNAL AI MARKET CONSENSUS</h4><div class="glass panel ai12-panel">'
 +'<p class="note">Distinct external AI models · free-tier-only configuration · no synthetic votes. This match’s market-by-market consensus is computed only from valid model responses.</p>'
 +'<div class="ai12-footer"><span class="tag">'+(result?result.out.filter(x=>x.ok).length+'/12 responses':state.active.length+'/12 configured')+'</span><button class="btn" id="ai12-run-'+escAI(m.id)+'" onclick="runAI12ForMatch(\''+escAI(m.id)+'\')">'+(result?'RERUN 12 AI MODELS':'RUN 12 AI MODELS')+'</button></div>'
 +'<div id="ai12-results-'+escAI(m.id)+'">'+renderResults(m.id)+'</div></div>';
};
})();
