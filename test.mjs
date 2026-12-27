import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {check,parseRules,pixels,convert,geometry,density} from './dist/core.mjs';
const def={width:35,height:45,dpi:300,limit:200,unit:'mm'};
test('Matches common dimensions and conversions',()=>{
  assert.deepEqual(pixels(def),[413,531]);
  assert.deepEqual(pixels({...def,unit:'in',width:2,height:2}),[600,600]);
  assert.equal(convert(2,'in','mm',300),50.8);
  assert.equal(convert(3.5,'cm','px',300),413.3858);
});
test('Rejects render sizes outside limits',()=>{
  for(const edits of [{width:0},{dpi:0},{height:NaN},{unit:'px',width:2.3},{width:9000},{limit:-1}])assert.ok(check({...def,...edits}));
});
test('Keeps photo upload limit separate from CV',()=>{
  assert.deepEqual(parseRules('Passport size photograph: 35 mm x 35 mm, 300 PPI. Formats: .jpg, .jpeg. File size: Maximum 1 MB. CV size should not exceed 500 KB.').fields,
    {width:35,height:35,unit:'mm',dpi:300,format:'JPG',limit:1,sizeUnit:'MB'});
});
test('Handles OCR example, inches and decimal comma',()=>{
  assert.deepEqual(parseRules('Application photo requirements\nDimensions: 600 x 600 pixels\nResolution: 300 DPI\nFile format: JPG\nMaximum file size: 150 KB').fields,
    {width:600,height:600,unit:'px',dpi:300,format:'JPG',limit:150,sizeUnit:'KB'});
  assert.deepEqual(parseRules('2" × 2" JPG').fields,{width:2,height:2,unit:'in',format:'JPG'});
  assert.deepEqual(parseRules('Foto: 3,5 cm por 4,5 cm, PNG').fields,{width:3.5,height:4.5,unit:'cm',format:'PNG'});
});
test('Asks for review of ambiguous limits, ignores standalone minimum',()=>{
  const r=parseRules('20 KB – 100 KB');
  assert.equal(r.ambiguous,true);assert.equal(r.fields.limit,100);
  assert.equal(parseRules('Minimum 50 KB').fields.limit,undefined);
  assert.deepEqual(parseRules('Please submit a portrait').fields,{});
});
test('No blank edges after extreme pan, zoom, rotation or different aspect ratios',()=>{
  for(const zoom of [100,123,300])for(const turn of [0,1,2,3])for(const [w,h] of [[600,600],[125,160],[413,531],[600,50]]){
    const {scale,dx,dy}=geometry(w,h,{width:640,height:800},{x:-10,y:10,zoom,turn});
    assert.ok((turn%2?800:640)*scale>=w+2*Math.abs(dx)-1e-8);
    assert.ok((turn%2?640:800)*scale>=h+2*Math.abs(dy)-1e-8);
  }
});
test('Writes and replaces JPEG and PNG densities without duplicates',async()=>{
  const data=readFileSync(new URL('./dist/portrait.png',import.meta.url));
  const tagged=Buffer.from(await density(data,'image/png',300).arrayBuffer());
  const next=Buffer.from(await density(tagged,'image/png',600).arrayBuffer());
  assert.equal(tagged.length,next.length);assert.equal(tagged.readUInt32BE(tagged.indexOf('pHYs')+4),11811);
  assert.equal(next.readUInt32BE(next.indexOf('pHYs')+4),23622);
  const jpeg=Buffer.from([255,216,255,217]);
  const out=Buffer.from(await density(jpeg,'image/jpeg',300).arrayBuffer());
  assert.equal(out.readUInt16BE(14),300);assert.equal(out.readUInt16BE(16),300);
  assert.equal((await density(out,'image/jpeg',400)).size,out.length);
});
