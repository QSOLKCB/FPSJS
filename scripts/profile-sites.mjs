// SPDX-License-Identifier: Apache-2.0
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
