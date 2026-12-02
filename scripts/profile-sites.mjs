// SPDX-License-Identifier: Apache-2.0
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';

// Match encoded file-URL directory boundaries, most specific (baseline) first.
// Unrelated URLs, built-ins and similar-but-distinct directories stay unchanged.
export function profileURLNormalizer(baseline,candidate){
  const prefix=path=>pathToFileURL(resolve(path)+sep).href;
  const base=prefix(baseline),root=prefix(candidate);
  return url=>url.startsWith(base)?'file://<baseline>/'+url.slice(base.length):
    url.startsWith(root)?'file://<candidate>/'+url.slice(root.length):url;
}

// Aggregate by the actual displayed location before truncating the ranking.
// V8 may report multiple stack nodes for the same location.
export function summarizeSites(head,normalizeURL=url=>url){
  const sites=new Map(),pending=[head];
  let sampledBytes=0;
  while(pending.length){
    const node=pending.pop();
    if(node.selfSize>0){
      const frame=node.callFrame;
      const site={function:frame.functionName,url:normalizeURL(frame.url),line:frame.lineNumber+1};
      const key=JSON.stringify([site.function,site.url,site.line]);
      const previous=sites.get(key);
      if(previous)previous.sampledBytes+=node.selfSize;
      else sites.set(key,{...site,sampledBytes:node.selfSize});
      sampledBytes+=node.selfSize;
    }
    for(const child of node.children??[])pending.push(child);
  }
  const ranked=[...sites.values()].sort((a,b)=>b.sampledBytes-a.sampledBytes);
  return {sampledBytes,topSites:ranked.slice(0,25)};
}
