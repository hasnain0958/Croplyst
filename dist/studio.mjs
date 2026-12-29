import {check,convert,clamp,pixels,geometry,paint,encode,parseRules,rounded} from './core.mjs';
import {translator} from './words.mjs';

const $=id=>document.getElementById(id);
const all=sel=>[...document.querySelectorAll(sel)];
const icon=(key,extra='')=>'<svg class="icon '+extra+'" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.85"><use href="icons.svg#'+key+'"></use></svg>';
all('[data-i]').forEach(el=>el.outerHTML=icon(el.dataset.i));
const defaults={width:35,height:45,unit:'mm',dpi:300,limit:200,sizeUnit:'KB',format:'JPG'};
const opts={...defaults};
let t=translator('en'),toastTimer;
function language(lang){
  t=translator(lang);
  document.documentElement.lang=lang;
  $('language').value=lang;
  all('[data-t]').forEach(el=>el.textContent=t(el.dataset.t));
  all('[data-tip]').forEach(el=>{
    el.title=t(el.dataset.tip);
    el.setAttribute('aria-label',el.title);
  });
  $('stage').setAttribute('aria-label',t('stage'));
  $('editor').setAttribute('aria-label',t('studio'));
  $('settings').setAttribute('aria-label',t('settings'));
  document.title = lang === 'en'
  ? 'Croplyst – Free Passport Photo Resizer & Image Compressor'
  : 'Croplyst | ' + t('studio');
}
$('language').onchange=()=>{
  language($('language').value);
  try{localStorage.setItem('croplyst-language',$('language').value)}catch{}
  refresh();
};
function toast(msg){
  clearTimeout(toastTimer);
  $('toast').hidden=false;$('toast').textContent=msg;
  toastTimer=setTimeout(()=>$('toast').hidden=true,3200);
}
const stage=$('stage'),board=$('board'),modal=$('modal'),body=$('modalBody');
let photo,example=true,view,frame,drag,loadCount=0;
let renderId=0,latest=null,refreshTimer,frameTick;
function setView(){
  view={zoom:example?115:100,turn:0,flip:false,x:0,y:0};
  $('flip').setAttribute('aria-pressed','false');
  $('grid').setAttribute('aria-pressed','false');
  board.classList.remove('guides');
  syncZoom();
}
function syncZoom(){
  $('zoom').value=view.zoom;
  $('zoom').style.setProperty('--pct',(view.zoom-100)/2+'%');
  $('zoomVal').textContent=view.zoom+'%';
  $('in').disabled=view.zoom>=300;
  $('out').disabled=view.zoom<=100;
}
async function imageFrom(file){
  if(file&&(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>25000000))throw Error();
  const url=file?URL.createObjectURL(file):'portrait.png';
  const img=new Image();
  img.src=url;
  try{
    await img.decode();
    if(!img.naturalWidth||img.naturalWidth*img.naturalHeight>40000000)throw Error();
    // Use one decoded frame, including for animated WebP inputs.
    return await createImageBitmap(img);
  }finally{if(file)URL.revokeObjectURL(url)}
}
async function loadPhoto(file){
  const id=++loadCount;
  $('save').disabled=true;
  try{
    const img=await imageFrom(file);
    if(id!==loadCount){img.close();return}
    if(photo)photo.close();
    photo=img;
    example=!file;
    $('sample').hidden=!example;
    $('clear').hidden=example;
    setView();
    refresh();
  }catch{
    if(id===loadCount){toast(t('fileError'));refresh()}
  }
}
function draw(){
  if(!photo)return;
  const w=board.clientWidth,h=board.clientHeight;
  if(!w||!h)return;
  const dpr=Math.min(devicePixelRatio||1,2);
  const [ow,oh]=pixels(check(opts)?defaults:opts);
  const scale=Math.min(w*.79/ow,h*.785/oh);
  const fw=ow*scale,fh=oh*scale,x=(w-fw)/2,y=(h-fh)/2;
  frame={x,y,w:fw,h:fh};
  const g=geometry(fw,fh,photo,view);
  view.x=g.dx/fw;view.y=g.dy/fh;
  if(stage.width!==Math.round(w*dpr))stage.width=Math.round(w*dpr);
  if(stage.height!==Math.round(h*dpr))stage.height=Math.round(h*dpr);
  const ctx=stage.getContext('2d');
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,w,h);
  // Only darken the portion of the image outside of the export window.
  if(opts.format==='JPG'){ctx.fillStyle='#fff';ctx.fillRect(x,y,fw,fh)}
  paint(ctx,x,y,fw,fh,photo,view);
  ctx.save();
  ctx.globalCompositeOperation='source-atop';
  ctx.fillStyle='rgba(12,27,54,.39)';
  ctx.beginPath();ctx.rect(0,0,w,h);ctx.rect(x,y,fw,fh);ctx.fill('evenodd');
  ctx.restore();
  Object.assign($('crop').style,{width:fw+'px',height:fh+'px',left:x+'px',top:y+'px'});
}
function status(kind,msg){
  const key=kind==='busy'?'LoaderCircle':kind==='error'?'CircleAlert':'CircleCheck';
  $('status').className='status '+kind;
  $('status').innerHTML=icon(key)+'<span></span>';
  $('status').lastChild.textContent=msg;
}
function sizeText(size){
  if(size<1000)return size+' B';
  const mult=size>=1000000?1000000:1000;
  return Math.ceil(size/mult*10)/10+(mult===1000?' KB':' MB');
}
function refresh(){
  const id=++renderId;
  clearTimeout(refreshTimer);cancelAnimationFrame(frameTick);
  latest=null;$('save').disabled=true;
  const issue=check(opts);
  if(issue){status('error',t(issue));return}
  frameTick=requestAnimationFrame(draw);
  if(!photo)return;
  if(!$('status').classList.contains('busy'))status('busy',t('processing'));
  if(!drag)refreshTimer=setTimeout(()=>prepare(id),115);
}
async function prepare(id){
  if(id!==renderId)return;
  const [width,height]=pixels(opts);
  const max=Math.floor(opts.limit*(opts.sizeUnit==='KB'?1000:1000000));
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');
  try{
    if(opts.format==='JPG'){ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height)}
    paint(ctx,0,0,width,height,photo,view);
    const file=await encode(canvas,opts.format,opts.dpi,max,()=>id!==renderId);
    if(id!==renderId)return;
    const info=width+' × '+height+' px  ·  '+sizeText(file.size)+'  ·  '+opts.format;
    if(file.size>max){
      status('error',sizeText(file.size)+' — '+t(opts.format==='PNG'?'largePng':'largeJpg'));return;
    }
    latest={file,name:'Croplyst-'+(example?'sample-':'')+width+'x'+height+'.'+opts.format.toLowerCase()};
    status('ready',info);
    $('save').disabled=false;
  }catch{if(id===renderId)status('error',t('failed'))}
  finally{canvas.width=canvas.height=1}
}
$('save').onclick=()=>{
  if(!latest)return;
  const link=document.createElement('a');
  const url=URL.createObjectURL(latest.file);
  link.href=url;link.download=latest.name;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
  toast(t('done'));
};
function syncFields(){
  for(const key in opts)if(key!=='format')$(key).value=opts[key];
  for(const key of ['jpg','png'])$(key).setAttribute('aria-pressed',String(opts.format===key.toUpperCase()));
}
function apply(newValues,reset=false){
  Object.assign(opts,newValues);
  syncFields();if(reset)setView();
  refresh();
}
for(const key of ['width','height','dpi','limit']){
  $(key).oninput=()=>{opts[key]=$(key).valueAsNumber;refresh()};
}
$('unit').onchange=()=>{
  const to=$('unit').value, from=opts.unit, dpi=opts.dpi||300;
  const change=n=>to==='px'?Math.max(1,Math.round(convert(n,from,to,dpi))):convert(n,from,to,dpi);
  apply({unit:to,width:change(opts.width||defaults.width),height:change(opts.height||defaults.height)});
};
$('sizeUnit').onchange=()=>{
  const to=$('sizeUnit').value;
  apply({sizeUnit:to,limit:rounded((opts.limit||0)*(to==='MB'?.001:1000))});
};
$('jpg').onclick=()=>apply({format:'JPG'});
$('png').onclick=()=>apply({format:'PNG'});
$('reset').onclick=()=>apply(defaults,true);
$('resetView').onclick=()=>{setView();refresh()};
$('rotate').onclick=()=>{
  view.turn=(view.turn+(view.flip?3:1))%4;
  view.x=view.y=0;refresh();
};
$('flip').onclick=()=>{
  view.flip=!view.flip;view.x*=-1;
  $('flip').setAttribute('aria-pressed',String(view.flip));refresh();
};
$('grid').onclick=()=>$('grid').setAttribute('aria-pressed',String(board.classList.toggle('guides')));
function expand(){
  const large=$('editor').classList.toggle('large');
  $('expand').innerHTML=icon(large?'Minimize':'Maximize');
  $('expand').title=t(large?'shrink':'expand');
  $('expand').setAttribute('aria-label',$('expand').title);
  $('settings').inert=large;document.querySelector('header').inert=large;document.querySelector('.heading').inert=large;
  $('expand').focus({preventScroll:true});
}
$('expand').onclick=expand;
function zoom(n){view.zoom=clamp(n,100,300);syncZoom();refresh()}
$('zoom').oninput=e=>zoom(+e.target.value);
$('out').onclick=()=>zoom(view.zoom-10);
$('in').onclick=()=>zoom(view.zoom+10);
stage.onpointerdown=e=>{
  if(!frame||!e.isPrimary||e.button!==0)return;
  stage.setPointerCapture(e.pointerId);
  drag={preX:e.clientX,preY:e.clientY,x:view.x,y:view.y,id:e.pointerId};
  board.classList.add('moving');
};
stage.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  view.x=drag.x+(e.clientX-drag.preX)/frame.w;view.y=drag.y+(e.clientY-drag.preY)/frame.h;
  refresh();
};
stage.onlostpointercapture=()=>{drag=null;board.classList.remove('moving');refresh()};
stage.onkeydown=e=>{
  const pair={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
  if(!pair||!frame)return;
  e.preventDefault();
  const step=e.shiftKey?12:2;
  view.x+=step*pair[0]/frame.w;view.y+=step*pair[1]/frame.h;refresh();
};
document.addEventListener('keydown',e=>{
  if(!modal.open&&e.key==='Escape'&&$('editor').classList.contains('large'))expand();
});
$('home').onclick=()=>{window.scrollTo({top:0,behavior:'smooth'})};
$('upload').onclick=()=>$('file').click();
$('file').onchange=e=>{if(e.target.files[0])loadPhoto(e.target.files[0]);e.target.value=''};
$('clear').onclick=()=>loadPhoto();
document.addEventListener('paste',e=>{
  const file=e.clipboardData?.files[0];
  if(!file)return;
  e.preventDefault();
  if(modal.open){if($('scanUpload'))readImage(file)}else loadPhoto(file);
});
document.addEventListener('dragover',e=>{
  if(!e.dataTransfer?.types.includes('Files'))return;
  e.preventDefault();
  if(modal.open)$('scanUpload')?.classList.add('over');
  else board.classList.add('dropping');
});
function undrag(){board.classList.remove('dropping');$('scanUpload')?.classList.remove('over')}
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)undrag()});
document.addEventListener('drop',e=>{
  e.preventDefault();undrag();
  const file=e.dataTransfer?.files[0];
  if(!file)return;
  if(modal.open){if($('scanUpload'))readImage(file)}else loadPhoto(file);
});
let lang='en';
try{lang=localStorage.getItem('croplyst-language')||'en'}catch{}
language(['en','es','hi'].includes(lang)?lang:'en');
setView();syncFields();loadPhoto();
new ResizeObserver(()=>draw()).observe(board);

function show(title,html){
  $('modalTitle').textContent=t(title);
  body.innerHTML=html;
  modal.showModal();modal.scrollTop=0;
}
let session=0,suggestion;
$('close').onclick=()=>modal.close();
modal.addEventListener('click',e=>{
  if(e.target!==modal)return;
  const rect=modal.getBoundingClientRect();
  if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)modal.close();
});
modal.onclose=()=>{session++;body.replaceChildren();suggestion=null};
$('guide').onclick=()=>{
  const steps=['ImagePlus','ScanText','Download'].map((key,i)=>
    '<div class="instruction"><span class="cardIcon">'+icon(key)+'</span><div><h3>'+t('guide'+(i+1))+'</h3><p>'+t('step'+(i+1))+'</p></div></div>'
  ).join('');
  show('how',steps+'<p class="note">'+t('check')+'</p><div class="actions"><button id="back" class="primary">'+t('back')+'</button></div>');
  $('back').onclick=()=>modal.close();
};
const presets=[['portrait',35,45,'mm'],['square',35,35,'mm'],['two',2,2,'in'],['mini',25,35,'mm'],['digital',600,600,'px'],['profile',400,400,'px'],['large',50,70,'mm'],['badge',3,4,'cm']];
const dims=f=>f.width+' × '+f.height+' '+f.unit;
all('.library').forEach(button=>button.onclick=()=>{
  show('library','<p class="intro">'+t('presetNote')+'</p><div class="search">'+icon('Search')+'<input type="search" id="query" autofocus placeholder="'+t('search')+'" aria-label="'+t('search')+'"></div><div class="presets" id="options"></div>');
  let saved=[];
  try{
    const list=JSON.parse(localStorage.getItem('croplyst-presets')||'[]');
    saved=list.filter(p=>typeof p.name==='string'&&p.data&&['mm','cm','px','in'].includes(p.data.unit)&&['JPG','PNG'].includes(p.data.format)&&['KB','MB'].includes(p.data.sizeUnit)&&!check(p.data)).slice(0,100);
  }catch{}
  const entry=document.createElement('div');
  entry.innerHTML='<div class="savePreset"><button id="storeNow" class="textBtn blue">'+icon('Plus')+t('store')+'</button></div><form hidden id="storeForm" class="savePreset"><input id="name" required maxlength="40" aria-label="'+t('storeName')+'" placeholder="'+t('storeName')+'"><button type="submit" class="textBtn blue">'+t('storeBtn')+'</button><button type="button" class="textBtn" id="stop" aria-label="'+t('close')+'">'+icon('X')+'</button></form><div role="status" id="presetMsg"></div>';
  $('options').before(entry);
  function store(items){
    try{localStorage.setItem('croplyst-presets',JSON.stringify(items));saved=items;render();return true}
    catch{$('presetMsg').textContent=t('unable');return false}
  }
  function editing(on){
    $('storeForm').hidden=!on;$('storeNow').parentElement.hidden=on;
    $('presetMsg').textContent='';
    if(on)$('name').focus();
  }
  $('storeNow').onclick=()=>editing(true);
  $('stop').onclick=()=>editing(false);
  $('storeForm').onsubmit=e=>{
    e.preventDefault();
    const name=$('name').value.trim();
    if(!name||check(opts)||saved.some(p=>p.name.toLowerCase()===name.toLowerCase())){
      $('presetMsg').textContent=t('unable');return;
    }
    $('query').value='';
    if(store([{name,data:{...opts}},...saved])){
      editing(false);$('name').value='';$('presetMsg').textContent=t('stored');
    }
  };
  function render(){
    const normalize=s=>s.toLowerCase().replace(/[\s×x*]/g,'');
    const q=normalize($('query').value);
    $('options').replaceChildren();
    for(const item of saved){
      const {name,data}=item;
      if(q&&!normalize(name+' '+dims(data)).includes(q))continue;
      const row=document.createElement('div');row.className='savedRow';
      const btn=document.createElement('button');btn.className='preset';
      const details=dims(data)+' · '+data.dpi+' DPI · '+data.format+' · '+data.limit+' '+data.sizeUnit;
      btn.innerHTML='<span>'+icon('FileImage')+'</span><span><span class="key"></span><small></small></span>';
      btn.querySelector('.key').textContent=name;btn.querySelector('small').textContent=details;
      btn.onclick=()=>{
        apply(Object.fromEntries(Object.keys(defaults).map(k=>[k,data[k]])));
        modal.close();toast(name+' · '+dims(data));
      };
      const remove=document.createElement('button');remove.className='removePreset';remove.title=t('remove')+' · '+name;
      remove.setAttribute('aria-label',remove.title);remove.innerHTML=icon('Trash2');
      remove.onclick=()=>{if(store(saved.filter(p=>p!==item)))$('presetMsg').textContent=''};
      row.append(btn,remove);$('options').append(row);
    }
    for(const [key,width,height,unit] of presets){
      const data={width,height,unit};
      if(q&&!normalize(t(key)+' '+dims(data)).includes(q))continue;
      const btn=document.createElement('button');btn.className='preset';
      btn.innerHTML='<span><b style="height:25px;width:'+(width/height*25)+'px"></b></span><span>'+t(key)+'<small>'+dims(data)+'</small></span>'+icon('ChevronRight');
      btn.onclick=()=>{apply(data);modal.close();toast(t(key)+' · '+dims(data))};
      $('options').append(btn);
    }
    if(!$('options').childElementCount)$('options').textContent=t('empty');
  }
  $('query').oninput=render;render();
});
$('scan').onclick=()=>{
  session++;
  show('scan','<p class="intro">'+t('scanIntro')+'</p><input type="file" hidden id="screenFile" accept="image/png,image/jpeg,image/webp">'+
    '<button id="scanUpload">'+icon('ScanText')+'<span>'+t('screenshot')+'</span><small>JPG, PNG, WebP</small></button>'+
    '<div class="row scanLabel"><label style="margin:0" for="ruleText">'+t('rules')+'</label><button class="textBtn blue" id="test">'+t('tryScan')+'</button></div>'+
    '<textarea id="ruleText" maxlength="8000" placeholder="35 × 45 mm, 300 DPI, JPG, max 200 KB"></textarea>'+
    '<div role="status" id="readout"></div>'+
    '<div class="actions"><button class="secondary" id="cancel">'+t('close')+'</button><button class="primary" disabled id="apply">'+t('apply')+'</button></div>');
  $('cancel').onclick=()=>modal.close();
  $('scanUpload').onclick=()=>$('screenFile').click();
  $('screenFile').onchange=e=>{if(e.target.files[0])readImage(e.target.files[0]);e.target.value=''};
  $('ruleText').oninput=review;
  $('apply').onclick=()=>{
    if(!suggestion)return;
    apply(suggestion);
    modal.close();toast(t('updated'));
  };
  $('test').onclick=()=>{
    // Render a real sample form excerpt, then run the same OCR as an upload.
    const c=document.createElement('canvas');
    c.width=820;c.height=292;
    const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,820,292);
    ctx.fillStyle='#162849';ctx.font='bold 35px Arial';
    ctx.fillText('Application photo requirements',30,54);
    ctx.font='32px Arial';
    ['Dimensions: 600 x 600 pixels','Resolution: 300 DPI','File format: JPG','Maximum file size: 150 KB'].forEach((line,i)=>ctx.fillText(line,30,115+48*i));
    const token=session;
    c.toBlob(img=>{if(token===session&&modal.open)readImage(img)},'image/png');
  };
};
function review(){
  const raw=$('ruleText').value.trim();
  const {fields,ambiguous}=parseRules(raw);
  const found=Object.keys(fields).length>0;
  const error=found?check({...defaults,...fields}):'';
  suggestion=found&&!error?fields:null;
  $('apply').disabled=!suggestion;
  if(!found||error){
    $('readout').textContent=error?t(error):raw?t('noMatch'):'';
    return;
  }
  const list=[fields.unit?dims(fields):'',fields.dpi?fields.dpi+' DPI':'',fields.format,fields.limit?'≤ '+fields.limit+' '+fields.sizeUnit:''].filter(Boolean);
  $('readout').innerHTML='<strong>'+t('review')+'</strong><div>'+list.join(' · ')+'</div><p>'+t(ambiguous?'multiple':'only')+'</p>';
}
let scriptLoad;
function loadOCR(){
  if(window.Tesseract)return Promise.resolve();
  if(!scriptLoad)scriptLoad=new Promise((ok,fail)=>{
    const script=document.createElement('script');script.src='ocr/tesseract.min.js';
    script.onload=ok;script.onerror=()=>{scriptLoad=null;fail(Error())};document.head.appendChild(script);
  });
  return scriptLoad;
}
async function readImage(file){
  if(!$('scanUpload')||$('scanUpload').disabled)return;
  const id=++session;
  const current=()=>id===session&&modal.open&&$('scanUpload');
  const busy=value=>{for(const key of ['scanUpload','test','ruleText'])$(key).disabled=value};
  busy(true);
  $('apply').disabled=true;$('ruleText').value='';
  $('readout').innerHTML=icon('LoaderCircle','busy')+t('reading');
  let img,worker,timeout,c,stopped=false;
  try{
    img=await imageFrom(file);
    if(!current())return;
    const scale=Math.min(3,Math.max(1,1300/img.width),2500/img.width,3200/img.height);
    c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));
    const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
    const preview=document.createElement('img');preview.alt=t('screenshot');preview.src=c.toDataURL('image/png');
    $('scanUpload').replaceChildren(preview);
    const base=new URL('ocr/',document.baseURI).href;
    const scan=async()=>{
      await loadOCR();
      if(!current()||stopped)return;
      worker=await window.Tesseract.createWorker('eng',1,{
        workerPath:base+'worker.min.js',workerBlobURL:false,corePath:base+'tesseract-core-lstm.js',
        langPath:base.slice(0,-1),cacheMethod:'none',gzip:true,
        logger:msg=>{
          if(current()&&!stopped&&msg.status==='recognizing text')$('readout').innerHTML=icon('LoaderCircle','busy')+t('reading')+' '+Math.round(msg.progress*100)+'%';
        },errorHandler:()=>{}
      });
      if(stopped||!current()){await worker.terminate();return}
      await worker.setParameters({tessedit_pageseg_mode:'6'});
      const result=await worker.recognize(c);
      return result.data.text.trim();
    };
    const raw=await Promise.race([scan(),new Promise((_,fail)=>timeout=setTimeout(()=>fail(Error()),45000))]);
    if(!current())return;
    if(!raw)throw Error();
    $('ruleText').value=raw.slice(0,8000);review();
  }catch{
    if(current())$('readout').textContent=t('scanError');
  }finally{
    stopped=true;clearTimeout(timeout);img?.close();
    if(c)c.width=c.height=1;
    if(worker)worker.terminate();
    if(current())busy(false);
  }
}
