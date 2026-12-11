#!/usr/bin/env node
/* Build static audit summaries from the committed prospective research ledger. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const DATA=path.join(ROOT,'data');
const report=JSON.parse(fs.readFileSync(path.join(DATA,'research-history.json'),'utf8'));
const o=report.overall||{},u=o.uncertainty||{},coverage=report.coverage||{},integrity=report.settledIntegrity||{};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=x=>Number.isFinite(x)?x.toFixed(3):'N/A';
const pct=x=>Number.isFinite(x)?(100*x).toFixed(1)+'%':'N/A';
const ci=x=>x&&Number.isFinite(x.low)&&Number.isFinite(x.high)?num(x.low)+'–'+num(x.high):'N/A';
const setText=(html,id,value)=>{
 const re=new RegExp('(<([a-z0-9]+)[^>]*\\bid="'+id+'"[^>]*>)[\\s\\S]*?(</\\2>)','i');
 return html.replace(re,(_,open,_tag,close)=>open+esc(value)+close);
};
const setBody=(html,id,body)=>{
 const re=new RegExp('(<tbody[^>]*\\bid="'+id+'"[^>]*>)[\\s\\S]*?(</tbody>)','i');
 return html.replace(re,(_,open,close)=>open+body+close);
};
const labels={'1X':'Double chance 1X','X2':'Double chance X2','12':'Double chance 12','H':'Home win','D':'Draw','A':'Away win','O0.5':'Over 0.5 goals','U0.5':'Under 0.5 goals','O1.5':'Over 1.5 goals','U1.5':'Under 1.5 goals','O2.5':'Over 2.5 goals','U2.5':'Under 2.5 goals','O3.5':'Over 3.5 goals','U3.5':'Under 3.5 goals','O4.5':'Over 4.5 goals','U4.5':'Under 4.5 goals','BttsY':'BTTS — Yes','BttsN':'BTTS — No'};
const marketRows=(report.byMarket||[]).map(m=>'<tr><td>'+esc(labels[m.key]||m.key)+'</td><td class="num">'+m.n+'</td><td class="num">'+m.fixtures+'</td><td class="num">'+m.hits+'</td><td class="num">'+pct(m.hitRate)+' ('+ci(m.uncertainty?.hitRate)+')</td><td class="num">'+pct(m.meanProbability)+'</td><td class="num">'+num(m.brier)+' ('+ci(m.uncertainty?.brier)+')</td><td class="num">'+num(m.logLoss)+' ('+ci(m.uncertainty?.logLoss)+')</td><td class="num">'+num(m.ece)+' ('+ci(m.uncertainty?.ece)+')</td></tr>').join('\n');
const calibrationRows=(o.calibration||[]).map(b=>{
 const observed=Number.isFinite(b.observedRate)?(b.observedRate*100).toFixed(1):'0';
 const mean=Number.isFinite(b.meanProbability)?(b.meanProbability*100).toFixed(1):'0';
 return '<div class="band"><span class="mono">'+esc(b.band).replace('-', '–')+'%</span><div class="track"><i style="width:'+observed+'%"></i><u style="left:'+mean+'%"></u></div><span class="nums">pred '+pct(b.meanProbability)+' (95% '+ci(b.uncertainty?.meanProbability)+') · obs '+pct(b.observedRate)+' (95% '+ci(b.uncertainty?.observedRate)+') · n='+b.n+'</span></div>';
}).join('\n');
const archiveRows=(report.archiveDates||[]).map(a=>'<tr><td class="mono">'+esc(a.date)+'</td><td class="num">'+a.fixtures+'</td><td class="num">'+a.fixturesWithMarkets+'</td><td class="num">'+a.marketRows+'</td><td class="mono">'+esc(a.engine||'N/A')+'</td></tr>').join('\n');
const pricing=Number(o.pricedN)>0?'Eligible timestamped pre-kickoff bookmaker snapshots: n='+o.pricedN+'. ROI '+pct(o.roi)+' (95% CI '+ci(u.roi)+'). CLV mean '+num(o.meanClvPp)+' (95% CI '+ci(u.meanClvPp)+', n='+o.clvN+').':'No eligible timestamped pre-kickoff bookmaker snapshots (priced n=0); ROI is not estimable. CLV mean is '+num(o.meanClvPp)+' (n='+o.clvN+'); no value is inferred.';
const clusters=u.clusters??o.fixtures??0;
const intervalText='95% fixture-cluster bootstrap (1,000 resamples; '+clusters+' fixture clusters): hit rate '+ci(u.hitRate)+'; mean probability '+ci(u.meanProbability)+'; Brier '+ci(u.brier)+'; log loss '+ci(u.logLoss)+'; ECE '+ci(u.ece)+'. ROI 95% CI '+ci(u.roi)+' (priced n='+(o.pricedN||0)+'); CLV mean 95% CI '+ci(u.meanClvPp)+' (n='+(o.clvN||0)+'). Exact sample size: n='+o.n+' settled market rows across '+o.fixtures+' fixtures. Market rows are correlated within fixtures.';
const calibrationRead='Calibration read: realized hit rate '+pct(o.hitRate)+' versus mean stated probability '+pct(o.meanProbability)+'. Calibration is not an edge or proof of predictive advantage.';
const sampleNote=o.fixtures+' settled fixtures and '+o.n+' market rows. Integrity split: '+(integrity.verified||0)+' hash-verified, '+(integrity.legacyUnhashed||0)+' legacy unhashed, '+(integrity.failed||0)+' hash-failed. Legacy rows remain disclosed, not labelled verified. Fixture clusters, not individual market rows, are resampled.';
const stamp=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Djibouti',dateStyle:'medium',timeStyle:'short',hour12:false}).format(new Date(report.generatedAt))+' EAT';

let home=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
for(const [id,value] of Object.entries({
 recordTitle:o.n.toLocaleString()+' resolved market forecasts · '+o.fixtures.toLocaleString()+' fixtures',
 recordN:o.n.toLocaleString(),recordHits:o.hits.toLocaleString(),recordHitsNote:'of '+o.n+' settled rows',recordFixtures:o.fixtures.toLocaleString(),
 recordHitRate:pct(o.hitRate),recordMeanProbability:pct(o.meanProbability),recordBrier:num(o.brier),
 recordLogLoss:num(o.logLoss),recordECE:num(o.ece),recordIntervals:intervalText,recordUpdated:'Recomputed '+stamp+' from the committed prospective ledger.',
 recordPricing:pricing,recordCalibrationRead:calibrationRead,recordSampleNote:sampleNote
})) home=setText(home,id,value);
fs.writeFileSync(path.join(ROOT,'index.html'),home);

let perf=fs.readFileSync(path.join(ROOT,'performance','index.html'),'utf8');
for(const [id,value] of Object.entries({
 perfRecordTitle:o.n.toLocaleString()+' resolved market forecasts · '+o.fixtures.toLocaleString()+' fixtures',
 perfN:o.n.toLocaleString(),perfHits:o.hits.toLocaleString(),perfFixtures:o.fixtures.toLocaleString(),
 perfHitRate:pct(o.hitRate),perfMeanP:pct(o.meanProbability),perfBrier:num(o.brier),perfLogLoss:num(o.logLoss),
 perfECE:num(o.ece),perfIntervals:intervalText,perfPricing:pricing,perfCalibrationRead:calibrationRead,
 perfSampleNote:sampleNote,marketNote:'Each market row displays exact market-row n and independent fixture count. Intervals are 95% fixture-cluster bootstrap estimates; N/A means the sample is too small to estimate a stable interval. Markets are correlated across fixtures.'
})) perf=setText(perf,id,value);
perf=setText(perf,'hashVerified',Number(integrity.verified||0).toLocaleString());
perf=setText(perf,'hashFailed',Number(integrity.failed||0).toLocaleString());
perf=setText(perf,'hashLegacy',Number(integrity.legacyUnhashed||0).toLocaleString());\nperf=setText(perf,'integrityNote','Settled-row integrity split: '+o.n+' total = '+(integrity.verified||0)+' hash-verified + '+(integrity.legacyUnhashed||0)+' legacy unhashed + '+(integrity.failed||0)+' hash-failed. Legacy rows remain included in the prospective timestamped record but are not described as hash-verified.');
perf=setBody(perf,'mktRows',marketRows);
perf=setBody(perf,'archiveRows',archiveRows);
const panelStart=perf.indexOf('<div class="panel" id="calibrationPanel">');
if(panelStart>=0){
 const openEnd=perf.indexOf('>',panelStart)+1;
 const panelEnd=perf.indexOf('\n    </div>\n  </section>',openEnd);
 if(panelEnd>=0)perf=perf.slice(0,openEnd)+calibrationRows+perf.slice(panelEnd);
}
fs.writeFileSync(path.join(ROOT,'performance','index.html'),perf);
console.log(JSON.stringify({generatedAt:report.generatedAt,n:o.n,fixtures:o.fixtures,markets:(report.byMarket||[]).length,calibrationBands:(o.calibration||[]).length,hashVerified:coverage.hashVerified,hashFailed:coverage.hashFailed}));
