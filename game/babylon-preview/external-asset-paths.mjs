/** Pure URL policy for locally imported third-party game-art files. */
export function resolveAllowedModelPath(filePath,baseUrl){
 if(typeof filePath!=='string'||filePath.length>256||
    !/^assets\/external\/imported\/grab3d\/[a-z0-9]+(?:-[a-z0-9]+)*\.glb$/i.test(filePath))
  throw new Error('external model path is outside the fixed local GLB allowlist');
 const base=new URL(baseUrl),url=new URL(filePath,base);
 const prefix=new URL('assets/external/imported/grab3d/',base).pathname;
 if(url.origin!==base.origin||!url.pathname.startsWith(prefix)||url.search||url.hash)
  throw new Error('external model path escapes the local import directory');
 return url;
}
export function resolveManifestPath(filePath,baseUrl){
 if(typeof filePath!=='string'||filePath.length>256||
    filePath!=='assets/external/imported/manifest.json')
  throw new Error('external model manifest path is not the fixed local manifest');
 const base=new URL(baseUrl),url=new URL(filePath,base);
 const prefix=new URL('assets/external/imported/',base).pathname;
 if(url.origin!==base.origin||!url.pathname.startsWith(prefix)||url.search||url.hash)
  throw new Error('external model manifest must remain inside the local import directory');
 return url;
}
