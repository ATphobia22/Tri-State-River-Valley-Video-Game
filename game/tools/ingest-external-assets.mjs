#!/usr/bin/env node
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';

const HERE=path.dirname(fileURLToPath(import.meta.url));
const GAME_ROOT=path.resolve(HERE,'..');
const PLAN_PATH=path.join(GAME_ROOT,'assets','external','ingestion-plan.json');
const OUTPUT_ROOT=path.join(GAME_ROOT,'assets','external','imported');
const TEMP_ROOT=path.join(GAME_ROOT,'.external-asset-staging');
const TRUSTED_HOSTS=Object.freeze({
  grab3d:Object.freeze(['grab3d.com']),
  ambientcg:Object.freeze(['ambientcg.com','acg-download.struffelproductions.com'])
});
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
export const isTrustedUrl=(value,source='grab3d')=>{
  const hosts=TRUSTED_HOSTS[source];
  if(!hosts)return false;
  let url;
  try{url=new URL(value);}catch{return false;}
  return url.protocol==='https:'&&!url.username&&!url.password&&
    hosts.some(host=>url.hostname===host||url.hostname.endsWith('.'+host));
};
export function validateModelSlug(slug,allowlist){
  if(typeof slug!=='string'||!Array.isArray(allowlist)||!allowlist.includes(slug)||
     !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))throw new Error('model slug is not on the ingestion allowlist');
  return slug;
}
export function validateGlb(input){
  const bytes=Buffer.from(input);
  if(bytes.length<28||bytes.toString('ascii',0,4)!=='glTF')throw new Error('GLB magic/header missing');
  if(bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length)throw new Error('GLB version or total length mismatch');
  let offset=12,json=null,binaryChunks=0,chunkIndex=0;
  while(offset+8<=bytes.length){
    const length=bytes.readUInt32LE(offset),kind=bytes.readUInt32LE(offset+4);
    offset+=8;
    if(length<0||offset+length>bytes.length)throw new Error('GLB chunk exceeds file boundary');
    const chunk=bytes.subarray(offset,offset+length);
    if(chunkIndex===0&&kind!==0x4e4f534a)throw new Error('GLB JSON chunk must be first');
    if(kind===0x4e4f534a){
      if(json!==null)throw new Error('GLB contains multiple JSON chunks');
      json=JSON.parse(chunk.toString('utf8').replace(/[\u0000\u0020]+$/,''));
    }else if(kind===0x004e4942)binaryChunks++;
    offset+=length;chunkIndex++;
  }
  if(offset!==bytes.length||!json||binaryChunks<1)throw new Error('GLB must contain complete JSON and BIN chunks');
  if(json.asset?.version!=='2.0')throw new Error('only glTF 2.0 assets are accepted');
  if(Array.isArray(json.extensionsRequired)&&json.extensionsRequired.length)throw new Error('required compressed/unsupported glTF extensions are not admitted by this import pass');
  for(const item of [...(json.buffers||[]),...(json.images||[])]){
    if(item.uri&&!item.uri.startsWith('data:'))throw new Error('external buffers and images are prohibited');
  }
  if(!Array.isArray(json.meshes)||json.meshes.length<1)throw new Error('GLB has no mesh payload');
  if(!Array.isArray(json.materials)||json.materials.length<1)throw new Error('GLB has no embedded material payload');
  return Object.freeze({meshes:json.meshes.length,materials:json.materials.length,
    nodes:(json.nodes||[]).length,skins:(json.skins||[]).length,animations:(json.animations||[]).length,
    images:(json.images||[]).length,extensionsUsed:json.extensionsUsed||[]});
}
async function fetchBytes(url,{maxBytes,expectedBytes,fetchImpl=globalThis.fetch,source='grab3d'}={}){
  if(!isTrustedUrl(url,source))throw new Error('download URL is not HTTPS on an approved publisher host');
  const response=await fetchImpl(url,{redirect:'follow',headers:{'user-agent':'river-valley-game-asset-import/1.0'}});
  if(!response.ok)throw new Error('download failed with HTTP '+response.status+': '+url);
  if(!isTrustedUrl(response.url||url,source))throw new Error('publisher download redirected outside approved hosts');
  const declared=Number(response.headers.get('content-length'));
  if(Number.isFinite(declared)&&declared>maxBytes)throw new Error('download exceeds configured byte limit');
  if(expectedBytes!==undefined&&expectedBytes>maxBytes)throw new Error('publisher expected byte count exceeds configured limit');
  const reader=response.body?.getReader();
  let bytes;
  if(reader){
    const parts=[];let size=0;
    try{
      while(true){
        const {done,value}=await reader.read();
        if(done)break;
        size+=value.byteLength;
        if(size>maxBytes){await reader.cancel('configured byte limit exceeded');throw new Error('download exceeds configured byte limit');}
        if(expectedBytes!==undefined&&size>expectedBytes){await reader.cancel('publisher byte length exceeded');throw new Error('download exceeds publisher expected byte length');}
        parts.push(Buffer.from(value));
      }
    }finally{reader.releaseLock();}
    bytes=Buffer.concat(parts,size);
  }else{
    bytes=Buffer.from(await response.arrayBuffer());
    if(bytes.length>maxBytes)throw new Error('download exceeds configured byte limit');
  }
  if(bytes.length<1||bytes.length>maxBytes)throw new Error('download byte count is outside the configured limit');
  if(expectedBytes!==undefined&&bytes.length!==expectedBytes)throw new Error('download byte count does not match publisher metadata');
  return bytes;
}
async function fetchJson(url,fetchImpl,source='grab3d'){
  const bytes=await fetchBytes(url,{maxBytes:2*1024*1024,fetchImpl,source});
  return {value:JSON.parse(bytes.toString('utf8')),bytes:bytes.length};
}
async function writeVerifiedFile(filePath,bytes){
  await mkdir(path.dirname(filePath),{recursive:true});
  await writeFile(filePath,bytes);
  return {bytes:bytes.length,sha256:sha256(bytes)};
}
async function ingestModel(slug,plan,fetchImpl,{outputRoot=OUTPUT_ROOT}={}){
  validateModelSlug(slug,plan.models);
  const apiUrl='https://grab3d.com/api/v1/models/'+slug+'.json';
  const metadataResponse=await fetchJson(apiUrl,fetchImpl,'grab3d');
  const metadata=metadataResponse.value;
  if(metadata.slug!==slug||metadata.license!=='CC0-1.0')throw new Error('publisher identity/license mismatch for '+slug);
  if(!metadata.origin||typeof metadata.origin.method!=='string'||typeof metadata.origin.aiContent!=='boolean')
    throw new Error('publisher origin/provenance metadata missing for '+slug);
  const glb=metadata.files?.find(file=>file.format==='glb'&&file.variant==='full');
  if(!glb||!Number.isSafeInteger(glb.bytes)||glb.bytes<1||glb.bytes>plan.limits.modelBytesEach||!isTrustedUrl(glb.url,'grab3d'))
    throw new Error('publisher full-quality GLB file record is invalid for '+slug);
  const [licenseBytes,sourceManifestResponse,modelBytes]=await Promise.all([
    fetchBytes(metadata.origin.licenseUrl||('https://grab3d.com/dl/'+slug+'/LICENSE.txt'),{maxBytes:256*1024,fetchImpl,source:'grab3d'}),
    fetchJson(metadata.origin.manifestUrl||('https://grab3d.com/dl/'+slug+'/manifest.json'),fetchImpl,'grab3d'),
    fetchBytes(glb.url,{maxBytes:plan.limits.modelBytesEach,expectedBytes:glb.bytes,fetchImpl,source:'grab3d'})
  ]);
  const sourceManifest=sourceManifestResponse.value;
  const licenseText=licenseBytes.toString('utf8');
  if(!/CC0\s*1\.0|CC0-1\.0|public domain/i.test(licenseText))throw new Error('downloaded publisher license document does not confirm CC0 for '+slug);
  const geometry=validateGlb(modelBytes);
  const base=path.join(outputRoot,'grab3d');
  const modelPath=path.join(base,slug+'.glb');
  const licensePath=path.join(base,slug,'LICENSE.txt');
  const sourceManifestPath=path.join(base,slug,'source-manifest.json');
  const modelIdentity=await writeVerifiedFile(modelPath,modelBytes);
  await writeVerifiedFile(licensePath,licenseBytes);
  const sourceManifestBytes=Buffer.from(JSON.stringify(sourceManifest,null,2)+'\n');
  await writeVerifiedFile(sourceManifestPath,sourceManifestBytes);
  return {
    slug,name:metadata.name?.en||slug,summary:metadata.summary||'',sourcePage:metadata.page,
    publisherApi:apiUrl,license:metadata.license,licenseEvidenceUrl:metadata.origin.licenseUrl,
    sourceManifestUrl:metadata.origin.manifestUrl,origin:metadata.origin,
    dimensionsMeters:metadata.specs?.dimensionsMeters,maps:metadata.specs?.maps||[],
    sourceTriangles:metadata.specs?.triangles??null,textureResolution:metadata.specs?.texturePx??null,
    geometry,downloadBytes:metadataResponse.bytes+licenseBytes.length+sourceManifestResponse.bytes+modelBytes.length,
    files:{model:{path:'assets/external/imported/grab3d/'+slug+'.glb',...modelIdentity},
      license:{path:'assets/external/imported/grab3d/'+slug+'/LICENSE.txt',bytes:licenseBytes.length,sha256:sha256(licenseBytes)},
      sourceManifest:{path:'assets/external/imported/grab3d/'+slug+'/source-manifest.json',
        bytes:Buffer.byteLength(JSON.stringify(sourceManifest,null,2)+'\n'),
        sha256:sha256(Buffer.from(JSON.stringify(sourceManifest,null,2)+'\n'))}}
  };
}
async function ingestMaterial(id,plan,fetchImpl,{outputRoot=OUTPUT_ROOT,tempRoot=TEMP_ROOT}={}){
  if(!plan.materialIds.includes(id)||!/^[A-Za-z0-9]+$/.test(id))throw new Error('material id is not on the fixed ambientCG allowlist');
  const apiUrl='https://ambientcg.com/api/v3/assets?id='+encodeURIComponent(id)+'&type=material&include=title,downloads,maps';
  const apiResponse=await fetchJson(apiUrl,fetchImpl,'ambientcg');
  const result=apiResponse.value;
  const metadata=result.assets?.find(asset=>asset.id.toLowerCase()===id.toLowerCase());
  if(!metadata)throw new Error('ambientCG did not return the requested material id: '+id);
  const download=metadata.downloads?.find(file=>file.attributes===plan.materialVariant&&file.extension==='zip');
  if(!download||!Number.isSafeInteger(download.size)||download.size<1||
     download.size>plan.limits.materialArchiveBytesEach||!isTrustedUrl(download.url,'ambientcg'))
    throw new Error('ambientCG selected archive is missing, oversized or invalid for '+id);
  const archive=await fetchBytes(download.url,{maxBytes:plan.limits.materialArchiveBytesEach,
    expectedBytes:download.size,fetchImpl,source:'ambientcg'});
  const tempDir=path.join(tempRoot,id);
  const archivePath=path.join(tempDir,id+'_'+plan.materialVariant+'.zip');
  const outputDir=path.join(outputRoot,'ambientcg',id);
  await mkdir(tempDir,{recursive:true});
  await writeFile(archivePath,archive);
  await mkdir(outputDir,{recursive:true});
  execFileSync('python3',[path.join(HERE,'extract-material-bundles.py'),archivePath,outputDir],{stdio:'inherit'});
  await rm(tempDir,{recursive:true,force:true});
  const extracted=JSON.parse(await readFile(path.join(outputDir,'bundle-manifest.json'),'utf8'));
  return {
    id,title:metadata.title||id,publisher:'ambientCG',sourceApi:apiUrl,downloadUrl:download.url,
    variant:plan.materialVariant,license:'CC0-1.0',licenseEvidenceUrl:plan.materialLicenseUrl,
    maps:metadata.maps||[],downloadBytes:apiResponse.bytes+archive.length,archive:{bytes:archive.length,sha256:sha256(archive)},
    extracted
  };
}
export async function ingestAll({root=GAME_ROOT,fetchImpl=globalThis.fetch}={}){
  const plan=JSON.parse(await readFile(path.join(root,'assets','external','ingestion-plan.json'),'utf8'));
  if(plan.schemaVersion!==1||plan.license!=='CC0-1.0'||plan.materialLicense!=='CC0-1.0')
    throw new Error('ingestion plan schema/license is not approved');
  if(plan.models.length!==plan.limits.modelCount||plan.materialIds.length!==plan.limits.materialCount)
    throw new Error('ingestion plan exceeds its fixed allowlist cardinalities');
    const outputRoot=path.join(root,'assets','external','imported');
  const tempRoot=path.join(root,'.external-asset-staging');
  await mkdir(outputRoot,{recursive:true});
  let totalBytes=0;
  const models=[];
  for(const slug of plan.models){
    const model=await ingestModel(slug,plan,fetchImpl,{outputRoot});
    totalBytes+=model.downloadBytes;
    if(totalBytes>plan.limits.totalDownloadBytes)throw new Error('total asset download budget exceeded');
    models.push(model);
  }
  const materialLicenseBytes=await fetchBytes(plan.materialLicenseUrl,{maxBytes:256*1024,fetchImpl,source:'ambientcg'});
  totalBytes+=materialLicenseBytes.length;
  if(totalBytes>plan.limits.totalDownloadBytes)throw new Error('total asset download budget exceeded');
  const materialLicenseIdentity=await writeVerifiedFile(
    path.join(outputRoot,'ambientcg','SOURCE-LICENSE.html'),materialLicenseBytes
  );
  const materials=[];
  for(const id of plan.materialIds){
    const material=await ingestMaterial(id,plan,fetchImpl,{outputRoot,tempRoot});
    totalBytes+=material.downloadBytes;
    if(totalBytes>plan.limits.totalDownloadBytes)throw new Error('total asset download budget exceeded');
    materials.push(material);
  }
  const manifest={
    schemaVersion:1,createdAt:new Date().toISOString(),classification:'third-party-game-art',
    license:'CC0-1.0',licenseUrl:plan.licenseUrl,
    publisher:'Grab3D',publisherPack:plan.publisherPack,
    materialPublisher:'ambientCG',materialLicense:'CC0-1.0',materialLicenseUrl:plan.materialLicenseUrl,
    materialLicenseFile:{path:'assets/external/imported/ambientcg/SOURCE-LICENSE.html',...materialLicenseIdentity},
    importedModelCount:models.length,importedMaterialCount:materials.length,totalDownloadBytes:totalBytes,
    models,materials
  };
  await writeFile(path.join(outputRoot,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  return manifest;
}
const isMain=process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url);
if(isMain){
  try{
    const manifest=await ingestAll();
    process.stdout.write(JSON.stringify({state:'ingested',models:manifest.importedModelCount,
      materials:manifest.importedMaterialCount,totalDownloadBytes:manifest.totalDownloadBytes},null,2)+'\n');
  }catch(error){
    process.stderr.write(String(error?.stack||error)+'\n');
    process.exitCode=1;
  }
}
