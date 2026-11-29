'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

test('downtown street-name signs receive readable, bounded text overlays',()=>{
 const root=path.resolve(__dirname,'../babylon-preview');
 const furniture=fs.readFileSync(path.join(root,'street-furniture.mjs'),'utf8');
 const text=fs.readFileSync(path.join(root,'street-sign-text.mjs'),'utf8');
 const stage=fs.readFileSync(path.join(root,'geo-stage.mjs'),'utf8');
 assert.match(furniture,/placements:Object\.freeze\(\{streetSigns:Object\.freeze\(layout\.streetSigns\.slice\(\)\)\}\)/);
 assert.match(text,/new DynamicTexture/);
 assert.match(text,/context\.fillText\(label/);
 assert.match(text,/maxSigns=24/);
 assert.match(text,/readableTextCount/);
 assert.match(stage,/mountStreetSignText\(scene,streetFurniture\.placements\.streetSigns/);
 assert.match(stage,/streetSignTextStage\?\.dispose\(\)/);
 assert.match(stage,/streetSignText:streetSignTextStage\?\.metadata/);
});
