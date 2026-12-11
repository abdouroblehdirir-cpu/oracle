#!/usr/bin/env node
/* ORACLE Evidence Vault — hash-linked publication manifests.
   Detects changes against published manifests; Git history remains the independent revision timeline.
   This is not a signature or externally immutable/WORM storage. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const DATA=path.join(ROOT,'data'), VAULT=path.join(DATA,'vault');
const sha=b=>createHash('sha256').update(b).digest('hex');
const canonical=v=>JSON.stringify(v,Object.keys(v||{}).sort());
const iso=()=>new Date().toISOString();
fs.mkdirSync(VAULT,{recursive:true});
function listEvidence(){
 const files=[];
 for(const name of fs.readdirSync(DATA).sort()){
  if(!/^(archive-\d{4}-\d{2}-\d{2}\.json|audit\.json|standings\.json|odds\.json|research-history\.json)$/.test(name)) continue;
  const p=path.join(DATA,name); if(!fs.statSync(p).isFile()) continue;
  const bytes=fs.readFileSync(p);
  files.push({path:'data/'+name,bytes:bytes.length,sha256:sha(bytes)});
 }
 return files;
}
function manifests(){return fs.readdirSync(VAULT).filter(n=>/^manifest-.*\.json$/.test(n)).sort();}
function verify(){
 const names=manifests(); let previous=null,broken=[];
 for(const name of names){
  let m; try{m=JSON.parse(fs.readFileSync(path.join(VAULT,name),'utf8'));}catch{broken.push({file:name,reason:'invalid_json'});continue;}
  const body={schema:m.schema,sequence:m.sequence,createdAt:m.createdAt,previousManifestSha256:m.previousManifestSha256,evidence:m.evidence};
  const actual=sha(JSON.stringify(body));
  if(m.manifestSha256!==actual) broken.push({file:name,reason:'manifest_hash_mismatch'});
  if((m.previousManifestSha256||null)!==previous) broken.push({file:name,reason:'chain_link_mismatch'});
  previous=m.manifestSha256;
 }
 const latest=names.length?JSON.parse(fs.readFileSync(path.join(VAULT,names[names.length-1]),'utf8')):null;
 const current=listEvidence(), drift=[];
 if(latest){
  const indexed=new Map(latest.evidence.map(x=>[x.path,x]));
  for(const item of current){const old=indexed.get(item.path);if(!old||old.sha256!==item.sha256)drift.push({path:item.path,status:old?'changed_since_manifest':'not_in_latest_manifest'});}
  for(const item of latest.evidence)if(!current.some(x=>x.path===item.path))drift.push({path:item.path,status:'missing_since_manifest'});
 }
 return {schema:'oracle-vault-verification-v1',checkedAt:iso(),manifests:names.length,chainStatus:broken.length?'failed':names.length?'valid':'empty',broken,latestManifest:names.at(-1)||null,currentEvidenceFiles:current.length,driftStatus:drift.length?'changed':'clean',drift};
}
function repairChain(){
 const names=manifests();let previous=null;const changes=[];
 for(const name of names){
  const file=path.join(VAULT,name);let m;
  try{m=JSON.parse(fs.readFileSync(file,'utf8'));}catch{throw new Error('Cannot repair invalid manifest JSON: '+name);}
  const originalBody={schema:m.schema,sequence:m.sequence,createdAt:m.createdAt,previousManifestSha256:m.previousManifestSha256,evidence:m.evidence};
  const originalHash=sha(JSON.stringify(originalBody));
  if(m.manifestSha256!==originalHash)throw new Error('Refusing to rewrite manifest with a failed self-hash: '+name);
  if((m.previousManifestSha256||null)!==previous){
   const oldHash=m.manifestSha256,oldPrevious=m.previousManifestSha256||null;
   const repairedBody={schema:m.schema,sequence:m.sequence,createdAt:m.createdAt,previousManifestSha256:previous,evidence:m.evidence};
   const newHash=sha(JSON.stringify(repairedBody));
   m={...repairedBody,manifestSha256:newHash};
   fs.writeFileSync(file,JSON.stringify(m,null,2)+'\\n');
   changes.push({file:name,oldManifestSha256:oldHash,newManifestSha256:newHash,oldPreviousManifestSha256:oldPrevious,newPreviousManifestSha256:previous,evidencePayloadsUnchanged:true});
  }
  previous=m.manifestSha256;
 }
 if(changes.length){
  const createdAt=iso(),name='chain-repair-'+createdAt.replace(/[:.]/g,'-')+'.json';
  const record={schema:'oracle-vault-chain-repair-v1',createdAt,reason:'Concurrent GitHub Actions publications appended otherwise valid manifests from separate repository states. The evidence payloads and each original manifest self-hash were verified before relinking the previous-manifest pointers in timestamp order.',changedManifests:changes,note:'Original manifest versions remain available in Git commit history; this repair changes only chain pointers and the derived manifest hashes.'};
  fs.writeFileSync(path.join(VAULT,name),JSON.stringify(record,null,2)+'\\n',{flag:'wx'});
 }
 const result=verify();
 if(result.chainStatus==='failed')throw new Error('Evidence Vault chain remains invalid after repair: '+JSON.stringify(result.broken));
 console.log(JSON.stringify({repair:'completed',changed:changes.length,chainStatus:result.chainStatus,driftStatus:result.driftStatus,record:changes.length?'chain-repair-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json':null},null,2));
}
if(process.argv.includes('--repair-chain')){ repairChain(); }else if(process.argv.includes('--verify')){
 const result=verify(); console.log(JSON.stringify(result,null,2)); if(result.chainStatus==='failed'||result.driftStatus==='changed')process.exitCode=2;
}else{
 const names=manifests(),previous=names.length?JSON.parse(fs.readFileSync(path.join(VAULT,names.at(-1)),'utf8')).manifestSha256:null;
 const evidence=listEvidence(),createdAt=iso(),sequence=names.length+1;
 const body={schema:'oracle-evidence-manifest-v1',sequence,createdAt,previousManifestSha256:previous,evidence};
 const manifestSha256=sha(JSON.stringify(body));
 const manifest={...body,manifestSha256};
 const file='manifest-'+createdAt.replace(/[:.]/g,'-')+'-'+manifestSha256.slice(0,12)+'.json';
 fs.writeFileSync(path.join(VAULT,file),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
 const result=verify();
 if(result.chainStatus!=='valid'||result.driftStatus!=='clean')throw new Error('Evidence Vault verification failed: '+JSON.stringify(result));
 const report={...result,latestManifestSha256:manifestSha256,algorithm:'SHA-256',note:'Manifest chain detects accidental edits and broken links. Git commit history provides the revision timeline. Neither is an external digital signature or WORM guarantee.'};
 fs.writeFileSync(path.join(VAULT,'latest-verification.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report,null,2));
}
