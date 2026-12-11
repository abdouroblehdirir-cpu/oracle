#!/usr/bin/env node
/* ORACLE cross-date historical research index.
   Uses only prospective archived market forecasts and completed, scored fixtures.
   Duplicate fixture-market rows are resolved to the earliest valid pre-kickoff forecast. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const DATA=path.join(ROOT,'data');
const sha=s=>createHash('sha256').update(s).digest('hex');
const stable=v=>{if(Array.isArray(v))return '['+v.map(x=>x===undefined?'null':stable(x)).join(',')+']';if(v&&typeof v==='object')return '{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';return JSON.stringify(v);};
function payload(f){const p=f.forecastIntegrity||{};return {schema:'oracle-forecast-v1',fixture:{id:String(f.id),league:String(f.league),kickoff:String(f.kickoff),homeId:String(f.home&&f.home.id),awayId:String(f.away&&f.away.id)},forecastAt:f.forecastAt||p.capturedAt||null,capturedAt:p.capturedAt||null,source:p.source||null,model:p.model||null,marketsVersion:p.marketsVersion||null,quality:p.quality||null,x12:f.x12||null,pick:f.pick?{key:f.pick.key,p:f.pick.p,risk:f.pick.risk||null}:null,markets:(f.markets||[]).map(m=>({key:m.key,p:m.p})).sort((a,b)=>String(a.key).localeCompare(String(b.key)))};}
function outcome(k,h,a){const t=h+a;if(k==='H')return h>a;if(k==='A')return a>h;if(k==='D')return h===a;if(k==='1X')return h>=a;if(k==='X2')return a>=h;if(k==='12')return h!==a;if(k==='O0.5')return t>0.5;if(k==='U0.5')return t<0.5;if(k==='O1.5')return t>1.5;if(k==='U1.5')return t<1.5;if(k==='O2.5')return t>2.5;if(k==='U2.5')return t<2.5;if(k==='O3.5')return t>3.5;if(k==='U3.5')return t<3.5;if(k==='O4.5')return t>4.5;if(k==='U4.5')return t<4.5;if(k==='BttsY')return h>0&&a>0;if(k==='BttsN')return h===0||a===0;if(k&&k.startsWith('CS')){const m=k.slice(2).match(/^(\d+)(\d+)$/);return !!m&&+m[1]===h&&+m[2]===a;}return null;}
const files=fs.readdirSync(DATA).filter(n=>/^archive-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
const selected=new Map(),dates=[],coverage={archives:files.length,fixturesSeen:0,fixturesWithMarkets:0,settledFixtures:0,prospectiveMarkets:0,settledMarkets:0,unsettledMarkets:0,duplicatesSkipped:0,invalidProbabilities:0,invalidKickoffOrForecastTime:0,postKickoffForecastsExcluded:0,unsupportedMarkets:0,hashVerified:0,hashFailed:0,legacyUnhashed:0,missingOdds:0,eligiblePricedMarkets:0,missingCLV:0};
for(const file of files){let archive;try{archive=JSON.parse(fs.readFileSync(path.join(DATA,file),'utf8'));}catch{continue;}
 const date=String(archive.date||file.slice(8,18));let fc=0,settled=0;
 for(const m of archive.matches||[]){coverage.fixturesSeen++;const markets=Array.isArray(m.markets)?m.markets:[];if(markets.length){coverage.fixturesWithMarkets++;fc+=markets.length;}
  const ko=Date.parse(m.kickoff),fa=Date.parse(m.forecastAt||(m.forecastIntegrity&&m.forecastIntegrity.capturedAt)||'');
  if(!Number.isFinite(ko)||!Number.isFinite(fa)){if(markets.length)coverage.invalidKickoffOrForecastTime+=markets.length;continue;}
  if(fa>=ko){coverage.postKickoffForecastsExcluded+=markets.length;continue;}
  const p=m.forecastIntegrity||{};let integrity='legacy';
  if(p.digest&&p.hashAlgorithm==='SHA-256'){integrity=sha(stable(payload(m)))===p.digest?'verified':'failed';if(integrity==='verified')coverage.hashVerified+=markets.length;else coverage.hashFailed+=markets.length;}else if(markets.length)coverage.legacyUnhashed+=markets.length;
  const h=Number.parseInt(m.home&&m.home.score,10),a=Number.parseInt(m.away&&m.away.score,10),isSettled=m.completed===true&&Number.isInteger(h)&&Number.isInteger(a);
  for(const mk of markets){const prob=Number(mk.p);if(!Number.isFinite(prob)||prob<0||prob>1){coverage.invalidProbabilities++;continue;}
   const y=isSettled?outcome(mk.key,h,a):null;if(isSettled&&y===null){coverage.unsupportedMarkets++;continue;}
   const fixtureKey=String(m.league||'')+'|'+String(m.id),key=fixtureKey+'|'+String(mk.key),row={id:String(m.id),fixtureKey,archiveDate:date,league:String(m.league||''),kickoff:m.kickoff,forecastAt:m.forecastAt||p.capturedAt,home:String(m.home&&m.home.name||''),away:String(m.away&&m.away.name||''),score:isSettled?h+':'+a:null,market:String(mk.key),label:String(mk.label||mk.key),probability:prob,model:String(p.model||archive.engine||'unattributed'),marketVersion:String(p.marketsVersion||archive.marketsVersion||'unattributed'),source:String(p.source||'unattributed'),integrity,outcome:y===null?null:(y?1:0)};
   const odds=mk.odds||{};row.oddsEligible=odds.provider==='OddFeeds'&&odds.period==='FT'&&!odds.inplay&&odds.freshAtForecast===true&&Number(odds.price)>1.5;row.oddsPrice=row.oddsEligible?Number(odds.price):null;
   const clv=mk.clv||{};row.clvPp=clv.provider==='OddFeeds'&&clv.status==='latest-pre-kickoff-snapshot'&&Number.isFinite(Number(clv.deltaPp))?Number(clv.deltaPp):null;
   const old=selected.get(key);if(old){coverage.duplicatesSkipped++;const earliest=Date.parse(row.forecastAt)<Date.parse(old.forecastAt)?row:old;const settled=row.outcome!==null?row:(old.outcome!==null?old:null);if(settled){earliest.outcome=settled.outcome;earliest.score=settled.score;earliest.resultArchiveDate=settled.resultArchiveDate||settled.archiveDate;}selected.set(key,earliest);}else selected.set(key,row);
  }
 }
 dates.push({date,fixtures:(archive.matches||[]).length,fixturesWithMarkets:(archive.matches||[]).filter(m=>m.markets&&m.markets.length).length,marketRows:fc,engine:archive.engine||null});
}
const records=[...selected.values()].sort((a,b)=>a.kickoff.localeCompare(b.kickoff)||a.id.localeCompare(b.id)||a.market.localeCompare(b.market));
const settledRecords=records.filter(x=>x.outcome!==null);
coverage.settledFixtures=new Set(settledRecords.map(x=>x.fixtureKey||x.league+'|'+x.id)).size;coverage.prospectiveMarkets=records.length;coverage.settledMarkets=settledRecords.length;coverage.unsettledMarkets=records.length-settledRecords.length;
coverage.missingOdds=settledRecords.filter(x=>!x.oddsEligible).length;coverage.eligiblePricedMarkets=settledRecords.filter(x=>x.oddsEligible).length;coverage.missingCLV=settledRecords.filter(x=>x.clvPp===null).length;
function calibrationError(rows){
 const n=rows.length;if(!n)return null;
 const bins=Array.from({length:5},(_,i)=>rows.filter(x=>Math.min(4,Math.floor(x.probability*5))===i));
 return bins.reduce((sum,bin)=>sum+(bin.length/n)*(bin.length?Math.abs(bin.reduce((s,x)=>s+x.probability,0)/bin.length-bin.reduce((s,x)=>s+x.outcome,0)/bin.length):0),0);
}
function clusteredIntervals(rows,seedKey){
 const ids=[...new Set(rows.map(x=>x.fixtureKey||x.league+'|'+x.id))];
 const clusters=ids.map(id=>rows.filter(x=>(x.fixtureKey||x.league+'|'+x.id)===id));
 if(ids.length<20)return {status:'insufficient_clusters',clusters:ids.length,iterations:0,hitRate:null,brier:null,logLoss:null,ece:null,meanProbability:null,calibration:null,roi:null,meanClvPp:null};
 let seed=0;for(const ch of seedKey)seed=(Math.imul(seed,31)+ch.charCodeAt(0))>>>0;
 const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const hit=[],brier=[],logLoss=[],ece=[],meanProbability=[],roi=[],clv=[];
 const calibrationRep=Array.from({length:5},()=>({mean:[],observed:[]}));
 for(let r=0;r<1000;r++){
  const sample=[];
  for(let k=0;k<clusters.length;k++)sample.push(...clusters[Math.floor(rand()*clusters.length)]);
  const n=sample.length;if(!n)continue;
  let h=0,bs=0,ll=0,mp=0,pn=0,profit=0;
  for(const x of sample){
   h+=x.outcome;bs+=(x.probability-x.outcome)**2;mp+=x.probability;
   const p=Math.max(1e-15,Math.min(1-1e-15,x.probability));
   ll-=x.outcome*Math.log(p)+(1-x.outcome)*Math.log(1-p);
   if(x.oddsEligible){pn++;profit+=x.outcome?x.oddsPrice-1:-1;}
   if(x.clvPp!==null)clv.push(x.clvPp);
  }
  hit.push(h/n);brier.push(bs/n);logLoss.push(ll/n);meanProbability.push(mp/n);
  const e=calibrationError(sample);if(e!==null)ece.push(e);
  for(let i=0;i<5;i++){
   const band=sample.filter(x=>Math.min(4,Math.floor(x.probability*5))===i);
   if(band.length){
    calibrationRep[i].mean.push(band.reduce((s,x)=>s+x.probability,0)/band.length);
    calibrationRep[i].observed.push(band.reduce((s,x)=>s+x.outcome,0)/band.length);
   }
  }
  if(pn)roi.push(profit/pn);
 }
 const q=a=>{if(!a.length)return null;a.sort((x,y)=>x-y);return {low:a[Math.floor(.025*(a.length-1))],high:a[Math.floor(.975*(a.length-1))]};};
 return {status:'cluster_bootstrap_95',clusters:ids.length,iterations:1000,hitRate:q(hit),brier:q(brier),logLoss:q(logLoss),ece:q(ece),meanProbability:q(meanProbability),meanClvPp:q(clv),calibration:calibrationRep.map((b,i)=>({band:(i*20)+'-'+((i+1)*20),meanProbability:q(b.mean),observedRate:q(b.observed)})),roi:q(roi)};
}
function summarize(rows,seedKey='all'){
 const n=rows.length;
 if(!n)return {n:0,fixtures:0,hits:0,hitRate:null,brier:null,logLoss:null,ece:null,meanProbability:null,calibration:[],pricedN:0,roi:null,clvN:0,meanClvPp:null,uncertainty:{status:'no_data',clusters:0}};
 const hits=rows.reduce((s,x)=>s+x.outcome,0);
 const brier=rows.reduce((s,x)=>s+(x.probability-x.outcome)**2,0)/n;
 const logLoss=rows.reduce((s,x)=>{const p=Math.max(1e-15,Math.min(1-1e-15,x.probability));return s-(x.outcome*Math.log(p)+(1-x.outcome)*Math.log(1-p));},0)/n;
 const meanProbability=rows.reduce((s,x)=>s+x.probability,0)/n;
 const bins=Array.from({length:5},(_,i)=>rows.filter(x=>Math.min(4,Math.floor(x.probability*5))===i));
 const calibration=bins.map((a,i)=>({band:(i*20)+'-'+((i+1)*20),n:a.length,meanProbability:a.length?a.reduce((s,x)=>s+x.probability,0)/a.length:null,observedRate:a.length?a.reduce((s,x)=>s+x.outcome,0)/a.length:null}));
 const ece=calibrationError(rows);
 const uncertainty=clusteredIntervals(rows,seedKey);
 calibration.forEach((b,i)=>{b.uncertainty=uncertainty.calibration?.[i]||null;});
 const priced=rows.filter(x=>x.oddsEligible),profit=priced.reduce((s,x)=>s+(x.outcome?x.oddsPrice-1:-1),0);
 const clv=rows.filter(x=>x.clvPp!==null);
 return {n,fixtures:new Set(rows.map(x=>x.fixtureKey||x.league+'|'+x.id)).size,hits,hitRate:hits/n,brier,logLoss,ece,meanProbability,uncertainty,calibration,pricedN:priced.length,roi:priced.length?profit/priced.length:null,clvN:clv.length,meanClvPp:clv.length?clv.reduce((s,x)=>s+x.clvPp,0)/clv.length:null};
}
function group(rows,keyFn){const map=new Map();for(const row of rows){const key=keyFn(row);if(!map.has(key))map.set(key,[]);map.get(key).push(row);}return [...map.entries()].map(([key,items])=>({key,...summarize(items,key)})).sort((a,b)=>b.n-a.n||a.key.localeCompare(b.key));}
function walkForward(rows){const out=[];const groups=new Map();for(const row of rows){const key=row.model+' | '+row.market;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);}for(const [key,items] of groups){items.sort((a,b)=>Date.parse(a.kickoff)-Date.parse(b.kickoff));let tested=0,skippedWarmup=0,modelLoss=0,baselineLoss=0;for(const row of items){const prior=rows.filter(x=>x.market===row.market&&Date.parse(x.kickoff)<Date.parse(row.kickoff));const priorModel=prior.filter(x=>x.model===row.model);const baseFixtures=new Map();for(const x of prior){const fk=x.fixtureKey||x.league+'|'+x.id;if(!baseFixtures.has(fk))baseFixtures.set(fk,x.outcome);}const modelFixtures=new Set(priorModel.map(x=>x.fixtureKey||x.league+'|'+x.id));if(baseFixtures.size<30||modelFixtures.size<30){skippedWarmup++;continue;}const prevalence=[...baseFixtures.values()].reduce((s,x)=>s+x,0)/baseFixtures.size;modelLoss+=(row.probability-row.outcome)**2;baselineLoss+=(prevalence-row.outcome)**2;tested++;}out.push({key,minimumPriorFixtures:30,tested,skippedWarmup,modelBrier:tested?modelLoss/tested:null,baselineBrier:tested?baselineLoss/tested:null,brierSkill:tested&&baselineLoss>0?1-modelLoss/baselineLoss:null,status:tested>=30?'research_sample':'insufficient_prior_history'});}return out.sort((a,b)=>b.tested-a.tested||a.key.localeCompare(b.key));}
const settledIntegrity={verified:settledRecords.filter(x=>x.integrity==='verified').length,failed:settledRecords.filter(x=>x.integrity==='failed').length,legacyUnhashed:settledRecords.filter(x=>x.integrity==='legacy').length};
const report={schema:'oracle-historical-research-v2',generatedAt:new Date().toISOString(),methodology:'prospective-deduplicated-market-v1',coverage,settledIntegrity,archiveDates:dates,overall:summarize(settledRecords,'overall'),byMarket:group(settledRecords,x=>x.market),byCompetitionMarket:group(settledRecords,x=>x.league+' | '+x.market),byModelMarket:group(settledRecords,x=>x.model+' | '+x.market),byDateMarket:group(settledRecords,x=>x.archiveDate+' | '+x.market),byMonthMarket:group(settledRecords,x=>x.kickoff.slice(0,7)+' | '+x.market),walkForward:walkForward(settledRecords),records};
const tmp=path.join(DATA,'research-history.json.tmp');fs.writeFileSync(tmp,JSON.stringify(report,null,2)+'\n');fs.renameSync(tmp,path.join(DATA,'research-history.json'));
console.log(JSON.stringify({generatedAt:report.generatedAt,coverage,markets:report.byMarket.length,competitionMarkets:report.byCompetitionMarket.length,modelMarkets:report.byModelMarket.length},null,2));
