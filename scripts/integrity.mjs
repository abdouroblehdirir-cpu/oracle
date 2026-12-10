#!/usr/bin/env node
/* ORACLE — reproducible forecast-integrity and bookmaker-snapshot audit.
   This audits attached forecast-time prices separately from the latest market snapshot.
   A later snapshot is never joined backwards to an older forecast. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const DATA=path.join(ROOT,'data');
const readRaw=name=>fs.existsSync(path.join(DATA,name))?fs.readFileSync(path.join(DATA,name),'utf8'):null;
const digest=raw=>raw?createHash('sha256').update(raw).digest('hex'):null;
const auditRaw=readRaw('audit.json'),oddsRaw=readRaw('odds.json');
const parse=(raw,label)=>{if(!raw)throw new Error(label+' is missing');try{return JSON.parse(raw);}catch{throw new Error(label+' is invalid JSON');}};
const audit=parse(auditRaw,'data/audit.json');
const snapshot=parse(oddsRaw,'data/odds.json');
if(snapshot.provider!=='OddFeeds'||!Array.isArray(snapshot.matches))throw new Error('OddFeeds snapshot schema is not recognized.');
const timestamp=value=>{
  const raw=String(value||'').trim();if(!raw)return null;
  const ms=Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(raw)?raw:raw+'Z');
  return Number.isFinite(ms)?ms:null;
};
const picks=Object.values(audit.marketPicks||{}).flat().filter(Boolean);
const fixtureIds=new Set(picks.map(p=>String(p.matchId||p.id||'')).filter(Boolean));
const attached=picks.filter(p=>p.odds&&typeof p.odds==='object');
const eligible=attached.filter(p=>{
  const q=p.odds,forecast=timestamp(p.forecastAt),quote=timestamp(q.datetime);
  return q.provider==='OddFeeds'&&q.period==='FT'&&q.inplay===false&&forecast!==null&&quote!==null&&
    quote<=forecast&&forecast-quote<=15*60*1000&&Number(q.price)>1&&
    String(q.bookmaker||'').trim()!==''&&q.bookmaker!=='Unknown';
});
const attachedAfterForecast=attached.filter(p=>{
  const forecast=timestamp(p.forecastAt),quote=timestamp(p.odds.datetime);
  return forecast!==null&&quote!==null&&quote>forecast;
}).length;
const invalidAttached=attached.filter(p=>{
  const q=p.odds;
  return q.provider!=='OddFeeds'||q.period!=='FT'||q.inplay!==false||timestamp(q.datetime)===null||
    !(Number(q.price)>1)||!String(q.bookmaker||'').trim()||q.bookmaker==='Unknown';
}).length;
const attachedStale=attached.filter(p=>{
  const forecast=timestamp(p.forecastAt),quote=timestamp(p.odds.datetime);
  return forecast!==null&&quote!==null&&quote<=forecast&&forecast-quote>15*60*1000;
}).length;

/* Audit every market row in every non-retrospective archive separately from
   settled performance rows. This makes prospective quote capture visible
   before fixtures settle, without backfilling later prices into old forecasts. */
const archiveNames=fs.readdirSync(DATA).filter(name=>/^archive-\d{4}-\d{2}-\d{2}\.json$/.test(name)).sort();
const archivedFixtures=[],archivedMarkets=[];
const archiveReasonCounts={};
for(const name of archiveNames){
  let archive;
  try{archive=JSON.parse(fs.readFileSync(path.join(DATA,name),'utf8'));}
  catch(error){console.warn('Skipping invalid archive in forecast-integrity report:',name,error.message);continue;}
  if(archive.retro||!Array.isArray(archive.matches))continue;
  for(const fixture of archive.matches){
    const markets=Array.isArray(fixture.markets)?fixture.markets:[];
    if(!markets.length)continue;
    const forecastAt=timestamp(fixture.forecastAt||(fixture.forecastIntegrity||{}).capturedAt);
    const fixtureKey=String(fixture.id||'')+'|'+String(fixture.kickoff||'');
    archivedFixtures.push({key:fixtureKey,forecastAt});
    for(const market of markets){
      const q=market.odds&&typeof market.odds==='object'?market.odds:null;
      const quoteAt=timestamp(q&&q.datetime);
      const hasQuote=!!q;
      const valid=q&&q.provider==='OddFeeds'&&q.period==='FT'&&q.inplay===false&&
        quoteAt!==null&&Number(q.price)>1&&String(q.bookmaker||'').trim()!==''&&q.bookmaker!=='Unknown';
      const eligible=!!(valid&&forecastAt!==null&&quoteAt<=forecastAt&&forecastAt-quoteAt<=15*60*1000);
      const after=!!(hasQuote&&forecastAt!==null&&quoteAt!==null&&quoteAt>forecastAt);
      const stale=!!(hasQuote&&forecastAt!==null&&quoteAt!==null&&quoteAt<=forecastAt&&forecastAt-quoteAt>15*60*1000);
      const invalid=!!(hasQuote&&!valid);
      const reason=String(market.oddsAudit&&market.oddsAudit.reason||(hasQuote?'attached_without_audit':'legacy_unclassified'));
      archiveReasonCounts[reason]=(archiveReasonCounts[reason]||0)+1;
      archivedMarkets.push({hasQuote,eligible,after,stale,invalid,forecastAt:forecastAt!==null,reason});
    }
  }
}
const distinctArchivedFixtures=new Set(archivedFixtures.map(x=>x.key)).size;
const prospectiveArchive={
  archiveFiles:archiveNames.length,
  distinctFixtures:distinctArchivedFixtures,
  forecastTimestampedFixtures:archivedFixtures.filter(x=>x.forecastAt!==null).length,
  fixturesMissingForecastAt:archivedFixtures.filter(x=>x.forecastAt===null).length,
  marketRows:archivedMarkets.length,
  recordsWithAttachedOdds:archivedMarkets.filter(x=>x.hasQuote).length,
  eligibleForecastTimeQuotes:archivedMarkets.filter(x=>x.eligible).length,
  missingOddsRecords:archivedMarkets.filter(x=>!x.hasQuote).length,
  quotesAfterForecast:archivedMarkets.filter(x=>x.after).length,
  staleBeforeForecast:archivedMarkets.filter(x=>x.stale).length,
  invalidAttachedQuotes:archivedMarkets.filter(x=>x.invalid).length,
  oddsAuditReasons:archiveReasonCounts
};

const quoteRows=snapshot.matches.flatMap(match=>(Array.isArray(match.quotes)?match.quotes:[]).map(q=>({matchId:String(match.id||''),q})));
const exactRows=new Map(),priceVariants=new Map(),bookmakers=new Set(),marketGroups=new Map(),bookmakerGroups=new Map(),fixtureMarketGroups=new Map();
const matchById=new Map(snapshot.matches.map(m=>[String(m.id||''),m]));
const freshness={freshWithin15m:0,aged15to60m:0,staleOver60m:0,unknownTimestamp:0,futureDated:0};
const marketNames={2:'Home win',3:'Draw',4:'Away win',5:'Double chance 1X',6:'Double chance 12',7:'Double chance X2',8:'Totals over',9:'Totals under',10:'BTTS yes',11:'BTTS no',29:'Corners over',30:'Corners under',46:'Cards over',47:'Cards under'};
const familyNames={result:'1X2 result',doubleChance:'Double chance',goals:'Goals totals',btts:'Both teams to score',corners:'Corners',cards:'Cards'};
const familyForType=type=>({2:'result',3:'result',4:'result',5:'doubleChance',6:'doubleChance',7:'doubleChance',8:'goals',9:'goals',10:'btts',11:'btts',29:'corners',30:'corners',46:'cards',47:'cards'}[Number(type)]||'other');
const periodName=id=>({0:'1st half',1:'Full time',6:'2nd half'}[Number(id)]||('Period '+id));
const now=Date.now(),snapshotTime=timestamp(snapshot.generatedAt);
let validTimestamps=0,invalidTimestamps=0,prematch=0,inplay=0,unknownState=0,invalidPrices=0,missingBookmakers=0;
let fullTimePrematchQuotes=0,fullTimeFreshQuotes=0,fullTimeAbove150Quotes=0,fullTimeFreshAbove150Quotes=0;
const fullTimeMarkets=new Set(),fullTimeFreshMarkets=new Set(),fullTimeBooks=new Set(),fullTimeFreshBooks=new Set();
for(const {matchId,q} of quoteRows){
  const quoteTime=timestamp(q.datetime),price=Number(q.price);
  if(quoteTime===null)invalidTimestamps++;else validTimestamps++;
  if(q.inplay===false)prematch++;else if(q.inplay===true)inplay++;else unknownState++;
  if(!(price>1))invalidPrices++;
  const book=String(q.bookmaker&&q.bookmaker.name||'').trim();
  if(!book||book==='Unknown')missingBookmakers++;else bookmakers.add(book);
  const quoteAge=snapshotTime!==null&&quoteTime!==null?snapshotTime-quoteTime:null;
  let freshnessClass='unknown';
  if(quoteAge===null){freshness.unknownTimestamp++;}
  else if(quoteAge<0){freshness.futureDated++;freshnessClass='future';}
  else if(quoteAge<=15*60*1000){freshness.freshWithin15m++;freshnessClass='fresh';}
  else if(quoteAge<=60*60*1000){freshness.aged15to60m++;freshnessClass='aging';}
  else{freshness.staleOver60m++;freshnessClass='stale';}
  const base=[matchId,book,q.period_id,q.type_id,q.hc,q.inplay,q.datetime].join('|');
  const full=base+'|'+String(q.price);
  exactRows.set(full,(exactRows.get(full)||0)+1);
  const variants=priceVariants.get(base)||new Set();variants.add(String(q.price));priceVariants.set(base,variants);
  const periodId=Number(q.period_id),typeId=Number(q.type_id),handicap=Number(q.hc||0);
  const marketKey=[periodId,typeId,handicap].join('|');
  const market=marketGroups.get(marketKey)||{periodId,typeId,handicap,quotes:0,prematch:0,inplay:0,bookmakers:new Set(),validTimestamps:0,minPrice:null,maxPrice:null,fullTimePrematchQuotes:0,freshFullTimeQuotes:0,freshAbove150Quotes:0,bestFreshPrice:null,bestFreshBook:null};
  market.quotes++;if(q.inplay===false)market.prematch++;if(q.inplay===true)market.inplay++;
  if(book&&book!=='Unknown')market.bookmakers.add(book);if(quoteTime!==null)market.validTimestamps++;
  if(price>1){market.minPrice=market.minPrice===null?price:Math.min(market.minPrice,price);market.maxPrice=market.maxPrice===null?price:Math.max(market.maxPrice,price);}
  if(periodId===1&&q.inplay===false){
    market.fullTimePrematchQuotes++;
    fullTimePrematchQuotes++;
    fullTimeMarkets.add(marketKey);
    if(price>1.5)fullTimeAbove150Quotes++;
    if(book&&book!=='Unknown')fullTimeBooks.add(book);
    if(freshnessClass==='fresh'&&price>1){
      market.freshFullTimeQuotes++;fullTimeFreshQuotes++;fullTimeFreshMarkets.add(marketKey);
      if(book&&book!=='Unknown')fullTimeFreshBooks.add(book);
      if(price>1.5)market.freshAbove150Quotes++,fullTimeFreshAbove150Quotes++;
      if(market.bestFreshPrice===null||price>market.bestFreshPrice){market.bestFreshPrice=price;market.bestFreshBook=book||'Unknown';}
    }
  }
  marketGroups.set(marketKey,market);
  if(matchId&&periodId===1&&q.inplay===false&&price>1){
    const sourceMatch=matchById.get(matchId),link=sourceMatch&&sourceMatch.oracleTargetMatch;
    if(link&&link.fixtureId!=null){
      const fixtureMarketKey=[matchId,periodId,typeId,handicap].join('|');
      const fm=fixtureMarketGroups.get(fixtureMarketKey)||{
        providerMatchId:matchId,providerHome:String(sourceMatch.teams&&sourceMatch.teams.home||''),providerAway:String(sourceMatch.teams&&sourceMatch.teams.away||''),
        providerKickoff:sourceMatch.start||null,oracleFixtureId:String(link.fixtureId),linkType:link.matchType||'unknown',
        market:marketNames[typeId]||('Type '+typeId),marketFamily:familyForType(typeId),familyLabel:familyNames[familyForType(typeId)]||'Other',
        handicap,quotes:0,bookmakers:new Set(),freshQuotes:0,freshAbove150Quotes:0,bestFreshPrice:null,bestFreshBook:null
      };
      fm.quotes++;if(book&&book!=='Unknown')fm.bookmakers.add(book);
      if(freshnessClass==='fresh'){
        fm.freshQuotes++;
        if(price>1.5)fm.freshAbove150Quotes++;
        if(fm.bestFreshPrice===null||price>fm.bestFreshPrice){fm.bestFreshPrice=price;fm.bestFreshBook=book||'Unknown';}
      }
      fixtureMarketGroups.set(fixtureMarketKey,fm);
    }
  }
  if(book&&book!=='Unknown'){
    const bg=bookmakerGroups.get(book)||{bookmaker:book,quotes:0,prematch:0,inplay:0,marketKeys:new Set(),fullTimePrematchQuotes:0,freshFullTimeQuotes:0,freshAbove150Quotes:0,freshWithin15m:0,aged15to60m:0,staleOver60m:0,unknownTimestamp:0};
    bg.quotes++;if(q.inplay===false)bg.prematch++;if(q.inplay===true)bg.inplay++;
    bg.marketKeys.add(marketKey);
    if(freshnessClass==='fresh')bg.freshWithin15m++;
    else if(freshnessClass==='aging')bg.aged15to60m++;
    else if(freshnessClass==='stale')bg.staleOver60m++;
    else bg.unknownTimestamp++;
    if(periodId===1&&q.inplay===false){bg.fullTimePrematchQuotes++;if(freshnessClass==='fresh'&&price>1){bg.freshFullTimeQuotes++;if(price>1.5)bg.freshAbove150Quotes++;}}
    bookmakerGroups.set(book,bg);
  }
}
const links=snapshot.matches.filter(m=>m.oracleTargetMatch&&m.oracleTargetMatch.fixtureId!=null);
const fixtureLinks=links.map(m=>({providerMatchId:String(m.id||''),providerHome:String(m.teams&&m.teams.home||''),providerAway:String(m.teams&&m.teams.away||''),providerKickoff:m.start||null,oracleFixtureId:String(m.oracleTargetMatch.fixtureId),matchType:m.oracleTargetMatch.matchType||'unknown',competition:m.oracleTargetMatch.competition||null,homeSimilarity:m.oracleTargetMatch.homeSimilarity??null,awaySimilarity:m.oracleTargetMatch.awaySimilarity??null,kickoffDifferenceMinutes:m.oracleTargetMatch.kickoffDifferenceMinutes??null,quoteRows:Array.isArray(m.quotes)?m.quotes.length:0}));
const missingProviderMatchIds=snapshot.matches.filter(m=>!String(m.id||'').trim()).length;
const linkedIds=new Set(links.map(m=>String(m.oracleTargetMatch.fixtureId)));
const overlap=[...linkedIds].filter(id=>fixtureIds.has(id)).length;
const coverage=snapshot.coverage||{};
const marketCoverage=[...marketGroups.values()].map(m=>({
  periodId:m.periodId,periodLabel:periodName(m.periodId),typeId:m.typeId,market:marketNames[m.typeId]||('Type '+m.typeId),
  marketFamily:familyForType(m.typeId),familyLabel:familyNames[familyForType(m.typeId)]||'Other',
  handicap:m.handicap,quotes:m.quotes,prematch:m.prematch,inplay:m.inplay,bookmakers:m.bookmakers.size,
  validTimestamps:m.validTimestamps,fullTimePrematchQuotes:m.fullTimePrematchQuotes,
  freshFullTimeQuotes:m.freshFullTimeQuotes,freshAbove150Quotes:m.freshAbove150Quotes,
  bestFreshPrice:m.bestFreshPrice,bestFreshBook:m.bestFreshBook,minPrice:m.minPrice,maxPrice:m.maxPrice
})).sort((a,b)=>a.periodId-b.periodId||a.typeId-b.typeId||a.handicap-b.handicap);
const fixtureMarketCoverage=[...fixtureMarketGroups.values()].map(m=>({
  providerMatchId:m.providerMatchId,providerHome:m.providerHome,providerAway:m.providerAway,providerKickoff:m.providerKickoff,
  oracleFixtureId:m.oracleFixtureId,linkType:m.linkType,market:m.market,marketFamily:m.marketFamily,familyLabel:m.familyLabel,
  periodId:1,periodLabel:'Full time',handicap:m.handicap,quotes:m.quotes,bookmakers:m.bookmakers.size,
  freshQuotes:m.freshQuotes,freshAbove150Quotes:m.freshAbove150Quotes,bestFreshPrice:m.bestFreshPrice,bestFreshBook:m.bestFreshBook
})).sort((a,b)=>a.providerHome.localeCompare(b.providerHome)||a.market.localeCompare(b.market)||a.handicap-b.handicap);
const bookmakerCoverage=[...bookmakerGroups.values()].map(b=>({
  bookmaker:b.bookmaker,quotes:b.quotes,prematch:b.prematch,inplay:b.inplay,marketKeys:b.marketKeys.size,
  fullTimePrematchQuotes:b.fullTimePrematchQuotes,freshFullTimeQuotes:b.freshFullTimeQuotes,
  freshAbove150Quotes:b.freshAbove150Quotes,freshWithin15m:b.freshWithin15m,
  aged15to60m:b.aged15to60m,staleOver60m:b.staleOver60m,unknownTimestamp:b.unknownTimestamp
})).sort((a,b)=>b.quotes-a.quotes||a.bookmaker.localeCompare(b.bookmaker));
const report={
  schema:'oracle-forecast-integrity-v1',
  generatedAt:new Date(now).toISOString(),
  methodology:{
    quoteFreshnessMinutes:15,
    eligibleQuoteRule:'OddFeeds FT pre-match; named bookmaker; valid decimal price > 1; quote timestamp <= forecast timestamp and <= 15 minutes old',
    retrospectiveOdds:'prohibited',
    conflictRule:'same provider match, bookmaker, period, market type, handicap, in-play state and timestamp with more than one distinct price',
    snapshotVsForecast:'latest snapshot diagnostics are kept separate from prices attached to published forecast records',
    snapshotFreshnessReference:'quote age is measured against the OddFeeds snapshot generation timestamp, not forecast time or the viewer clock'
  },
  sourceDigests:{auditSha256:digest(auditRaw),oddsSnapshotSha256:digest(oddsRaw)},
  audit:{
    updated:audit.updated||null,records:picks.length,distinctFixtures:fixtureIds.size,
    forecastTimestamped:picks.filter(p=>timestamp(p.forecastAt)!==null).length,
    recordsWithAttachedOdds:attached.length,eligibleForecastTimeQuotes:eligible.length,
    missingOddsRecords:picks.length-attached.length,quotesAfterForecast:attachedAfterForecast,
    staleBeforeForecast:attachedStale,invalidAttachedQuotes:invalidAttached
  },
  prospectiveArchive,
  snapshot:{
    provider:snapshot.provider,generatedAt:snapshot.generatedAt||null,
    ageMs:snapshotTime===null?null:Math.max(0,now-snapshotTime),
    selectedMatches:snapshot.matches.length,linkedOracleFixtures:links.length,
    targetOracleFixtures:Number(coverage.oracleTargetFixtureCount)||0,
    exactLinks:Number(coverage.oracleTargetExactMatches)||0,highConfidenceAliases:Number(coverage.oracleTargetAliasMatches)||0,
    settledAuditFixtureOverlap:overlap,
    quoteRows:quoteRows.length,uniqueBookmakers:bookmakers.size,providerMatchIdsMissing:missingProviderMatchIds,fixtureLinks,prematchQuoteRows:prematch,
    inplayQuoteRows:inplay,unknownInplayStateRows:unknownState,
    validQuoteTimestamps:validTimestamps,invalidOrMissingQuoteTimestamps:invalidTimestamps,
    invalidPrices:invalidPrices,missingBookmakerLabels:missingBookmakers,
    identicalDuplicateRows:[...exactRows.values()].reduce((n,x)=>n+Math.max(0,x-1),0),
    potentialConflictingQuoteKeys:[...priceVariants.values()].filter(x=>x.size>1).length,
    quoteFreshness:freshness,
    fullTimePrematch:{quoteRows:fullTimePrematchQuotes,freshQuotes:fullTimeFreshQuotes,above150Quotes:fullTimeAbove150Quotes,freshAbove150Quotes:fullTimeFreshAbove150Quotes,uniqueMarketLines:fullTimeMarkets.size,freshMarketLines:fullTimeFreshMarkets.size,bookmakers:fullTimeBooks.size,freshBookmakers:fullTimeFreshBooks.size},
    bookmakerCoverage,
    fixtureMarketCoverage,
    marketCoverage
  },
  source:(process.env.GITHUB_SERVER_URL&&process.env.GITHUB_RUN_ID)?{
    repository:process.env.GITHUB_REPOSITORY||null,
    runId:process.env.GITHUB_RUN_ID,
    runUrl:(process.env.GITHUB_SERVER_URL+'/'+process.env.GITHUB_REPOSITORY+'/actions/runs/'+process.env.GITHUB_RUN_ID),
    commit:process.env.GITHUB_SHA||null,
    note:'A hash proves file content is unchanged; it cannot prove when the content was made. The git commit that first publishes each evidence file is timestamped by GitHub independently, so commit history is the timing evidence.'
  }:undefined,
  warnings:[]
};
if(!report.prospectiveArchive.eligibleForecastTimeQuotes)report.warnings.push('No eligible forecast-time bookmaker quotes are attached to archived forecast markets.');
if(!report.audit.eligibleForecastTimeQuotes)report.warnings.push('No eligible forecast-time prices are attached to settled audit records; historical ROI and CLV remain unavailable.');
if(report.prospectiveArchive.fixturesMissingForecastAt)report.warnings.push('Some archived forecast fixtures do not have a parseable forecast timestamp.');
if(report.snapshot.ageMs===null||report.snapshot.ageMs>2*60*60*1000)report.warnings.push('The latest bookmaker snapshot is older than two hours or has no valid generation timestamp.');
if(report.snapshot.linkedOracleFixtures<report.snapshot.targetOracleFixtures)report.warnings.push('Some target ORACLE fixtures are not linked to a provider match in the latest snapshot.');
if(!report.snapshot.fullTimePrematch.freshQuotes)report.warnings.push('The latest snapshot contains no full-time pre-match quotes fresh within 15 minutes of snapshot generation.');
if(report.snapshot.quoteFreshness.futureDated)report.warnings.push('Some quote timestamps are later than the snapshot generation time and are excluded from freshness eligibility.');
if(report.snapshot.providerMatchIdsMissing)report.warnings.push('Some provider snapshot matches are missing their provider match ID; duplicate and conflict analysis for those rows is incomplete.');
if(report.snapshot.invalidOrMissingQuoteTimestamps||report.snapshot.invalidPrices||report.snapshot.missingBookmakerLabels)report.warnings.push('The latest snapshot contains quote rows with missing or invalid core fields.');
if(report.snapshot.identicalDuplicateRows)report.warnings.push('Identical repeated quote rows were detected; they are counted, not silently removed.');
if(report.snapshot.potentialConflictingQuoteKeys)report.warnings.push('Potential same-timestamp bookmaker/market price conflicts require provider-level review.');
fs.writeFileSync(path.join(DATA,'integrity.json'),JSON.stringify(report));
console.log('ORACLE forecast integrity audit:',JSON.stringify({
  archiveRows:report.audit.records,fixtures:report.audit.distinctFixtures,
  forecastTimeQuotes:report.audit.eligibleForecastTimeQuotes,
  snapshotMatches:report.snapshot.selectedMatches,linked:report.snapshot.linkedOracleFixtures,
  quoteRows:report.snapshot.quoteRows,bookmakers:report.snapshot.uniqueBookmakers,freshFullTimeQuotes:report.snapshot.fullTimePrematch.freshQuotes,fixtureMarketRows:report.snapshot.fixtureMarketCoverage.length,duplicateRows:report.snapshot.identicalDuplicateRows,
  potentialConflicts:report.snapshot.potentialConflictingQuoteKeys,warnings:report.warnings.length
}));
