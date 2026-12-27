// Width and height are always expressed in the same unit. A KB is 1000
// bytes so the output stays within both decimal and binary upload limits.
export const perInch = {in:1,mm:25.4,cm:2.54};
export const rounded = n=>Math.round(n*10000)/10000;
export const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export function pixels(opts){
  const factor = opts.unit==='px'?1:opts.dpi/perInch[opts.unit];
  return [Math.round(opts.width*factor),Math.round(opts.height*factor)];
}
export function convert(v,from,to,dpi){
  return rounded(v*(perInch[to]||dpi)/(perInch[from]||dpi));
}
export function check(opts) {
  if (![opts.width,opts.height,opts.dpi,opts.limit].every(n=>Number.isFinite(n)&&n>0)) return "positive";
  if (!Number.isInteger(opts.dpi)||opts.dpi>2400) return "badDpi";
  if (opts.unit==='px'&&(!Number.isInteger(opts.width)||!Number.isInteger(opts.height))) return "pxInt";
  const [w,h]=pixels(opts);
  if (w<1||h<1||w>8000||h>8000||w*h>20000000||Math.max(w/h,h/w)>12) return "tooBig";
  return '';
}
const dimRE=/(\d{1,5}(?:\.\d+)?)\s*(mm|cm|in|px|["″])?\s*(?:[x×✕*✖]|by|por)\s*(\d{1,5}(?:\.\d+)?)\s*(mm|cm|in|px|["″])?(?![\d.])/gi;
export function parseRules(original){
  let s=original.toLowerCase().normalize('NFKC')
    .replace(/(\d),(\d)/g,'$1.$2').replace(/\b(millime(?:tre|ter)s?|milímetros?)\b/g,'mm')
    .replace(/\b(centime(?:tre|ter)s?|centímetros?)\b/g,'cm')
    .replace(/\b(inch(?:es)?|pulgadas?)\b/g,'in')
    .replace(/p[ií]x(?:e|é)?l(?:es|s)?\b/g,'px').replace(/kilobytes?/g,'kb').replace(/megabytes?/g,'mb')
    .replace(/\(\s*(width|height|w|h|wide|high|ancho|alto)\s*\)/g,' ')
    .replace(/\b(width|height|wide|high)\b(?=\s*[x×*])/g,'')
    .replace(/([0-9])\s*([km])\s*b\b/g,'$1$2b').replace(/(\d)[o](?=[o0\s]|\b)/g,'$10');
  // A separate signature or CV often appears below the photo requirements.
  const photoStart=s.search(/(?:photograph|photo|fotograf[ií]a|foto|headshot)\b/);
  if(photoStart>=0){
    const start=/(?:signature|résumé|resume|\bcv\b|firma|thumb impression)/.test(s.slice(0,photoStart))?s.lastIndexOf('\n',photoStart)+1:0;
    const end=s.slice(photoStart).search(/(?:signature|résumé|resume|\bcv\b|firma|thumb impression)/);
    s=s.slice(start,end>=0?end+photoStart:undefined);
  }
  let fields={},ambiguous=false;
  s=s.split(/(?:\bcv\b|r[ée]sum[ée]|signature|thumb impression|\bfirma\b)(?=[^\n]{0,40}\d)/i)[0];
  const dpi=s.match(/(\d{2,4})\s*(?:dpi|ppi|ppp|dots per inch|pixels per inch)\b/i)||s.match(/\b(?:dpi|ppi|ppp)\s*[:=-]?\s*(\d{2,4})/);
  if(dpi) fields.dpi=Number(dpi[1]);
  const matches=Array.from(s.matchAll(dimRE)).filter(m=>m[2]||m[4]||(+m[1]>=100&&+m[3]>=100));
  const d=matches[0];
  if(d){
    if(matches.length>1)ambiguous=true;
    let unit=(d[4]||d[2]||'px').replace(/["″]/g,'in');
    if(d[2]&&d[4]&&d[2]!==d[4])ambiguous=true;
    else {fields.width=+d[1]; fields.height=+d[3]; fields.unit=unit;}
    if(!d[2]&&!d[4])ambiguous=true;
  }else{
    const width=s.match(/(?:width|ancho)[:\s=]*(\d+(?:\.\d+)?)\s*(px|mm|cm|in)?/);
    const height=s.match(/(?:height|alto)[:\s=]*(\d+(?:\.\d+)?)\s*(px|mm|cm|in)?/);
    if(width&&height&&(width[2]||height[2])){
      if(width[2]&&height[2]&&width[2]!==height[2])ambiguous=true;
      else {fields.width=+width[1];fields.height=+height[1];fields.unit=width[2]||height[2];}
    }
  }
  const sizes=[...s.matchAll(/(\d+(?:\.\d+)?)\s*(kb|mb)\b/g)];
  const limits=sizes.filter(m=>!/(?:min(?:imum)?|at least|more than|greater than|mínimo)\s*(?:file )?(?:size)?\s*[:=]?\s*$/.test(s.slice(0,m.index)));
  const asBytes=m=>Number(m[1])*(m[2]==='mb'?1000000:1000);
  if(limits.length){
    const mx=limits.sort((a,b)=>asBytes(b)-asBytes(a))[0];
    fields.limit=+mx[1]; fields.sizeUnit=mx[2].toUpperCase();
  }
  if(sizes.length>1||/\d\s*[-–—]\s*\d+\s*[km]b/.test(s)||sizes.length!==limits.length)ambiguous=true;
  if(/\bjpe?g\b/.test(s)) fields.format='JPG';
  else if(/\bpng\b/.test(s))fields.format='PNG';
  return {fields,ambiguous};
}
// The crop center and scale are independent of preview size. Share exactly
// the same transform between the high-DPI preview and the exported pixels.
export function geometry(w,h,img,view){
  const iw=view.turn%2?img.height:img.width, ih=view.turn%2?img.width:img.height;
  const scale=Math.max(w/iw,h/ih)*view.zoom/100;
  const ax=Math.max(0,(iw*scale-w)/2),ay=Math.max(0,(ih*scale-h)/2);
  return {scale,dx:clamp(view.x*w,-ax,ax),dy:clamp(view.y*h,-ay,ay)};
}
export function paint(ctx,x,y,w,h,img,view){
  const g=geometry(w,h,img,view);
  ctx.save();
  ctx.translate(x+w/2+g.dx,y+h/2+g.dy);
  ctx.scale(view.flip?-1:1,1);
  ctx.rotate(view.turn*Math.PI/2);
  ctx.scale(g.scale,g.scale);
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  ctx.drawImage(img,-img.width/2,-img.height/2);
  ctx.restore();
}
function crc32(bytes){
  let c=0xffffffff;
  for (const x of bytes){
    c^=x;
    for(let b=0;b<8;b++)c=c&1?(c>>>1)^0xedb88320:c>>>1;
  }
  return (c^0xffffffff)>>>0;
}
export function density(data,type,dpi){
  if(type==='image/jpeg'){
    if(data[0]!==255||data[1]!==216)throw Error('JPEG');
    // JFIF densities are big-endian dots per inch.
    const app=new Uint8Array([255,224,0,16,74,70,73,70,0,1,1,1,dpi>>8,dpi&255,dpi>>8,dpi&255,0,0]);
    const start=(data[2]===255&&data[3]===224&&data[6]===74&&data[7]===70)?4+data[4]*256+data[5]:2;
    return new Blob([data.subarray(0,2),app,data.subarray(start)],{type});
  }
  const parts=[data.subarray(0,8)], read=new DataView(data.buffer,data.byteOffset,data.byteLength);
  const phys=new Uint8Array(21),set=new DataView(phys.buffer);
  set.setUint32(0,9);phys.set([112,72,89,115],4);
  const ppm=Math.round(dpi/0.0254);
  set.setUint32(8,ppm);set.setUint32(12,ppm);phys[16]=1;
  set.setUint32(17,crc32(phys.subarray(4,17)));
  for(let offset=8;offset<data.byteLength;){
    const end=offset+12+read.getUint32(offset);
    if(end>data.byteLength)throw Error('PNG');
    const label=String.fromCharCode(...data.subarray(offset+4,offset+8));
    if(label!=='pHYs')parts.push(data.subarray(offset,end));
    if(label==='IHDR')parts.push(phys);
    offset=end;
  }
  return new Blob(parts,{type});
}
export async function encode(canvas,format,dpi,max,stale=()=>false){
  const type=format==='JPG'?'image/jpeg':'image/png';
  const output=async q=>{
    const raw=await new Promise(ok=>canvas.toBlob(ok,type,q));
    if(!raw||raw.type!==type)throw Error('Format');
    return density(new Uint8Array(await raw.arrayBuffer()),type,dpi);
  };
  let best=await output(.97);
  if(best.size<=max||format==='PNG'||stale())return best;
  let lo=.01,hi=.97;
  best=await output(lo);
  if(best.size>max)return best;
  for(let i=0;i<7&&!stale();i++){
    let q=(lo+hi)/2;
    const file=await output(q);
    if(file.size<=max){best=file;lo=q;}else hi=q;
  }
  return best;
}
