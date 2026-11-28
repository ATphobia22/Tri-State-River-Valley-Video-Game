const SHA256=/^[0-9a-f]{64}$/i;

export function resolveCourthouseAsset(manifest,anchors){
 if(!manifest||!Array.isArray(manifest.models))throw new TypeError('courthouse model manifest is required');
 if(typeof manifest.source!=='string'||!manifest.source.includes('Original model geometry'))
  throw new Error('project-original model source is required');
 if(typeof manifest.license!=='string'||!manifest.license.includes('Project-original'))
  throw new Error('project-original distribution license is required');
 const model=manifest.models.find(item=>item?.name==='courthouse');
 if(!model||!Number.isSafeInteger(model.bytes)||model.bytes<12||
    !Number.isSafeInteger(model.meshes)||model.meshes<1||!SHA256.test(model.sha256||''))
  throw new Error('courthouse GLB byte count, mesh count or SHA-256 receipt is invalid');
 const landmark=anchors?.courthouse,provenance=model.architecturalProvenance;
 if(!landmark||!provenance||provenance.id!=='courthouse'||
    provenance.horizontalFootprintSourceObjectID!==landmark.footprintObjectID)
  throw new Error('courthouse model and source footprint identity do not match');
 if(provenance.heightEvidence!=='UNMEASURED_ARTISTIC_PROPORTIONS')
  throw new Error('courthouse height must remain explicitly artistic');
 if(typeof provenance.license!=='string'||!provenance.license.includes('Project-original'))
  throw new Error('courthouse model-specific project-original license is required');
 const nominal=provenance.nominalFootprintMeters,dimensions=landmark.dimensionsMeters;
 if(!Array.isArray(nominal)||nominal.length!==2||
    ![nominal[0],nominal[1],dimensions?.width,dimensions?.depth].every(Number.isFinite)||
    Math.abs(nominal[0]-dimensions.width)>.1||Math.abs(nominal[1]-dimensions.depth)>.1)
  throw new Error('courthouse artistic model footprint does not fit its source-linked game anchor');
 if(!Number.isFinite(landmark.rotationRadians))throw new Error('courthouse game rotation is invalid');
 return Object.freeze({
  name:'courthouse',
  bytes:model.bytes,
  sha256:model.sha256,
  meshCount:model.meshes,
  source:manifest.source,
  license:provenance.license,
  footprintObjectID:landmark.footprintObjectID,
  position:Object.freeze({x:0,y:0,z:0}),
  rotationY:landmark.rotationRadians,
  nominalFootprintMeters:Object.freeze([nominal[0],nominal[1]]),
  nominalMaxHeightMeters:provenance.nominalMaxHeightMeters,
  heightEvidence:provenance.heightEvidence,
  surveyAuthority:false,
  geodeticRegistrationRequired:false
 });
}
