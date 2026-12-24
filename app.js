(function(){
'use strict';
var MONTHS_AR=['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
var WD=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
var CH={all:'الكل',obour:'العبور',direct:'بيع مباشر',retail:'بيع قطاعي'};
var CHCODE={obour:0,direct:1,retail:2};
var DATA=null, VIEW=null, state={channel:'all',open:{}};

/* ---------- helpers ---------- */
function fmt(n){ if(n==null||isNaN(n)) return '—'; return Math.round(n).toLocaleString('en-US'); }
function pct(x){ return (x>=0?'+':'−')+Math.abs(x).toFixed(1)+'%'; }
function arDate(iso){ var p=iso.split('-'); return (+p[2])+' '+MONTHS_AR[(+p[1])-1]+' '+p[0]; }
function arDateTime(d){ var h=d.getHours(), m=d.getMinutes(), ap=h<12?'ص':'م', hh=h%12; if(hh===0)hh=12;
  return d.getDate()+' '+MONTHS_AR[d.getMonth()]+' '+d.getFullYear()+'، '+hh+':'+String(m).padStart(2,'0')+' '+ap; }
function el(id){ return document.getElementById(id); }
function toast(msg){ var t=el('toast'); t.textContent=msg; t.classList.add('show'); clearTimeout(t._t); t._t=setTimeout(function(){t.classList.remove('show');},2600); }

/* ---------- storage ---------- */
var DB='sales_dash', STORE='kv';
function openDB(){ return new Promise(function(res,rej){ try{ var r=indexedDB.open(DB,1);
  r.onupgradeneeded=function(){ r.result.createObjectStore(STORE); };
  r.onsuccess=function(){ res(r.result); }; r.onerror=function(){ rej(r.error); }; }catch(e){ rej(e); } }); }
function dbGet(k){ return openDB().then(function(db){ return new Promise(function(res,rej){
  var tx=db.transaction(STORE,'readonly').objectStore(STORE).get(k);
  tx.onsuccess=function(){ res(tx.result||null); }; tx.onerror=function(){ rej(tx.error); }; }); }); }
function dbSet(k,v){ return openDB().then(function(db){ return new Promise(function(res,rej){
  var t=db.transaction(STORE,'readwrite').objectStore(STORE).put(v,k);
  t.onsuccess=function(){ res(true); }; t.onerror=function(){ rej(t.error); }; }); }); }
function dbDel(k){ return openDB().then(function(db){ return new Promise(function(res){
  var t=db.transaction(STORE,'readwrite').objectStore(STORE).delete(k);
  t.onsuccess=function(){ res(true); }; t.onerror=function(){ res(false); }; }); }); }

/* ---------- parsing ---------- */
function norm(s){ return String(s==null?'':s).toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]/g,''); }
var ALIAS={
  date:['postingdate','date','postingdate1','invoicedate','docdate'],
  doc:['basedocumentnumber','basedocumentno','documentnumber','docnumber','docnum','basedocnum','documentno'],
  vendor:['vendorcode','customercode','cardcode','bpcode','customer'],
  qty:['outquantity','outqty','quantity','qty','netquantity'],
  value:['itemlinetotal','linetotal','itemlinetotalvalue','linetotalvalue','total'],
  channel:['saleschannel','channel'],
  price:['unitpriceindoc','unitprice','price']
};
function findCol(hdr,keys){ for(var i=0;i<hdr.length;i++){ if(keys.indexOf(norm(hdr[i]))>=0) return i; } return -1; }
function toDate(v){
  if(v==null||v==='') return null;
  if(v instanceof Date){ if(isNaN(v)) return null; return new Date(Date.UTC(v.getFullYear(),v.getMonth(),v.getDate())); }
  if(typeof v==='number'){ var ms=Math.round((v-25569)*86400000); var d=new Date(ms); return isNaN(d)?null:d; }
  var s=String(v).trim();
  var m=s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
  if(m) return new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));
  m=s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/);
  if(m){ var a=+m[1],b=+m[2]; var dd=a>12?a:(b>12?b:a), mm=a>12?b:(b>12?a:b);
    return new Date(Date.UTC(+m[3],mm-1,dd)); }
  var d2=new Date(s); return isNaN(d2)?null:new Date(Date.UTC(d2.getFullYear(),d2.getMonth(),d2.getDate()));
}
function isoOf(d){ return d.toISOString().slice(0,10); }
function chanFromVendor(v){
  var s=String(v||'').trim().toUpperCase();
  var n=parseInt(s.replace(/[^0-9]/g,''),10);
  if(isNaN(n)) return null;
  if(n===44) return 'retail';
  if(n===2||n===28||(n>=290&&n<=321)) return 'obour';
  return 'direct';
}
function chanFromText(t){
  var s=String(t||'');
  if(/عبور/.test(s)) return 'obour';
  if(/قطاع/.test(s)) return 'retail';
  if(/مباشر/.test(s)) return 'direct';
  if(/obour/i.test(s)) return 'obour';
  if(/retail/i.test(s)) return 'retail';
  if(/direct/i.test(s)) return 'direct';
  return null;
}
function buildFromAOA(aoa){
  var hi=-1;
  for(var i=0;i<Math.min(aoa.length,15);i++){
    var row=aoa[i]||[]; var hit=0;
    for(var j=0;j<row.length;j++){ var n=norm(row[j]);
      if(/postingdate|basedocumentnumber|itemlinetotal|outquantity|vendorcode/.test(n)) hit++; }
    if(hit>=2){ hi=i; break; }
  }
  if(hi<0) throw new Error('لم أجد صف العناوين في الملف. تأكد أنه تصدير الاستعلام نفسه.');
  var hdr=aoa[hi];
  var cD=findCol(hdr,ALIAS.date), cDoc=findCol(hdr,ALIAS.doc), cV=findCol(hdr,ALIAS.vendor),
      cQ=findCol(hdr,ALIAS.qty), cVal=findCol(hdr,ALIAS.value), cCh=findCol(hdr,ALIAS.channel),
      cPr=findCol(hdr,ALIAS.price);
  if(cD<0||cDoc<0) throw new Error('الملف لا يحتوي على تاريخ الترحيل أو رقم المستند.');
  if(cVal<0&&cPr<0) throw new Error('الملف لا يحتوي على قيمة السطر أو سعر الوحدة.');
  var dateIdx={}, dates=[], docIdx={}, docs=[], rows=[];
  var minD=null, maxD=null, skipped=0;
  for(var r=hi+1;r<aoa.length;r++){
    var row2=aoa[r]; if(!row2) continue;
    var dt=toDate(row2[cD]);
    if(!dt){ skipped++; continue; }
    var doc=String(row2[cDoc]==null?'':row2[cDoc]).trim();
    if(!doc){ skipped++; continue; }
    var qty=Number(row2[cQ]);
    if(isNaN(qty)) qty=0; qty=Math.abs(qty);
    var val=Number(row2[cVal]);
    if(isNaN(val)||val===0){ var p=Number(row2[cPr]); if(!isNaN(p)&&qty) val=Math.abs(qty*p); else val=0; }
    if(!isFinite(val)) val=0;
    var ch=null;
    if(cCh>=0) ch=chanFromText(row2[cCh]);
    if(!ch) ch=chanFromVendor(cV>=0?row2[cV]:'');
    if(!ch) ch='direct';
    var ds=isoOf(dt);
    if(minD===null||ds<minD) minD=ds; if(maxD===null||ds>maxD) maxD=ds;
    var di=dateIdx[ds]; if(di===undefined){ di=dates.length; dateIdx[ds]=di; dates.push(ds); }
    var doi=docIdx[doc]; if(doi===undefined){ doi=docs.length; docIdx[doc]=doi; docs.push(doc); }
    rows.push([di,doi,CHCODE[ch],qty,Math.round(val*100)/100]);
  }
  if(!rows.length) throw new Error('لم أجد سطوراً صالحة في الملف.');
  return {dates:dates,docs:docs,rows:rows,meta:{rows:rows.length,skipped:skipped,from:minD,to:maxD}};
}
function parseCSV(text){
  text=text.replace(/^\uFEFF/,'');
  var first=text.slice(0,2000).split('\n')[0]||'';
  var delim=(first.split(';').length>first.split(',').length)?';':',';
  var rows=[], cur=[], field='', q=false;
  for(var i=0;i<text.length;i++){
    var c=text[i];
    if(q){ if(c==='"'){ if(text[i+1]==='"'){field+='"';i++;} else q=false; } else field+=c; }
    else if(c==='"') q=true;
    else if(c===delim){ cur.push(field); field=''; }
    else if(c==='\n'){ cur.push(field); rows.push(cur); cur=[]; field=''; }
    else if(c==='\r'){}
    else field+=c;
  }
  if(field!==''||cur.length){ cur.push(field); rows.push(cur); }
  return rows;
}

/* ---------- aggregation ---------- */
function agg(ch){
  var use=ch==='all'?null:CHCODE[ch];
  var months={}, tot={val:0,qty:0,docs:{},n:0}, docsTot={};
  var byYM={};
  for(var i=0;i<DATA.rows.length;i++){
    var r=DATA.rows[i];
    if(use!==null&&r[2]!==use) continue;
    var ds=DATA.dates[r[0]], ym=ds.slice(0,7), dd=ds.slice(8,10);
    var m=months[ym]; if(!m){ m={val:0,qty:0,docs:{},days:{}}; months[ym]=m; }
    m.val+=r[4]; m.qty+=r[3]; m.docs[r[1]]=1;
    var d=m.days[dd]; if(!d){ d={val:0,qty:0,docs:{}}; m.days[dd]=d; }
    d.val+=r[4]; d.qty+=r[3]; d.docs[r[1]]=1;
    tot.val+=r[4]; tot.qty+=r[3]; tot.docs[r[1]]=1; tot.n++;
    byYM[ym]=(byYM[ym]||0)+r[4];
  }
  var list=[];
  for(var k in months){ if(!months.hasOwnProperty(k)) continue;
    var mo=months[k], y=+k.slice(0,4), mi=+k.slice(5,7)-1;
    var prevKey=(y-1)+'-'+k.slice(5,7);
    var prev=byYM[prevKey];
    var g=(prev&&prev>0)?((mo.val-prev)/prev*100):null;
    list.push({key:k,y:y,mi:mi,val:mo.val,qty:mo.qty,trucks:Object.keys(mo.docs).length,
      days:mo.days,growth:g});
  }
  list.sort(function(a,b){ return a.key<b.key?1:-1; });
  return {total:{val:tot.val,qty:tot.qty,trucks:Object.keys(tot.docs).length,lines:tot.n},
          months:list,byYM:byYM};
}

/* ---------- render ---------- */
function render(){
  var box=el('content');
  if(!DATA){ box.innerHTML=''; el('emptyState').style.display='block'; el('filebar').style.display='none'; return; }
  el('emptyState').style.display='none';
  var a=agg(state.channel);
  var meta=DATA.meta||{};
  // file bar
  var fb=el('filebar'); fb.style.display='flex';
  var srcName=meta.fileName||'البيانات المرفقة';
  var when=meta.savedAt?arDateTime(new Date(meta.savedAt)):'';
  fb.innerHTML='<span>📄 <b>'+esc(srcName)+'</b></span>'+
    (when?'<span>· آخر تحميل: '+when+'</span>':'')+
    (meta.rows?'<span>· '+fmt(meta.rows)+' سطر</span>':'')+
    '<button class="linkbtn" id="clearBtn">مسح</button>';

  var from=meta.from||(DATA.dates.length?DATA.dates.slice().sort()[0]:''),
      to=meta.to||(DATA.dates.length?DATA.dates.slice().sort().slice(-1)[0]:'');
  var periodTxt=from?('من '+arDate(from)+' إلى '+arDate(to)):'';

  // total growth: same months last year
  var gTot=null;
  if(to){
    var curYear=+to.slice(0,4), sumCur=0, sumPrev=0, matched=0;
    for(var gi=0;gi<a.months.length;gi++){
      var gm=a.months[gi];
      if(gm.y!==curYear) continue;
      var pk=(curYear-1)+'-'+gm.key.slice(5);
      if(a.byYM[pk]!=null&&a.byYM[pk]>0){ sumCur+=gm.val; sumPrev+=a.byYM[pk]; matched++; }
    }
    if(matched>0&&sumPrev>0) gTot=((sumCur-sumPrev)/sumPrev*100);
  }
  var avg=a.total.qty?(a.total.val/a.total.qty):0;
  var html='';
  html+='<div class="card">'+
    '<div class="sumhead"><h2>ملخص الفترة'+(state.channel==='all'?'':' — '+CH[state.channel])+'</h2><span class="period">'+esc(periodTxt)+'</span></div>'+
    '<div class="big"><span class="k">إجمالي القيمة</span><span class="v num">'+fmt(a.total.val)+'</span><span class="u">دينار عراقي</span></div>'+
    '<div class="big"><span class="k">إجمالي الكمية</span><span class="v num">'+fmt(a.total.qty)+'</span><span class="u">علبة (وحدة البيع كما هي في SAP)</span></div>'+
    '<div class="grid2">'+
      '<div class="mini"><span class="k">الشيبمنتات (سيارات)</span><span class="v num">'+fmt(a.total.trucks)+'</span><span class="s">مستند تسليم مميز</span></div>'+
      '<div class="mini"><span class="k">متوسط سعر العلبة</span><span class="v num">'+fmt(avg)+'</span><span class="s">د.ع</span></div>'+
      '<div class="mini"><span class="k">عدد السطور</span><span class="v num">'+fmt(a.total.lines)+'</span><span class="s">سطر صنف</span></div>'+
      '<div class="mini"><span class="k">النمو السنوي</span><span class="v num">'+(gTot==null?'—':pct(gTot))+'</span><span class="s">'+(gTot==null?'يحتاج بيانات السنة السابقة':'مقارنة بنفس الفترة')+'</span></div>'+
    '</div></div>';

  html+='<h2 class="sec">الشهور</h2><div class="months">';
  for(var mi=0;mi<a.months.length;mi++){
    var m=a.months[mi];
    var open=!!state.open[m.key];
    var gTxt=(m.growth==null)?'—':pct(m.growth);
    var gCls=(m.growth==null)?'':(m.growth>=0?'up':'down');
    var mAvg=m.qty?m.val/m.qty:0;
    html+='<div class="m'+(open?' open':'')+'" data-k="'+m.key+'">'+
      '<button class="mhead" data-k="'+m.key+'">'+
        '<div class="mtop"><div class="mname">'+MONTHS_AR[m.mi]+'<span>'+m.y+'</span></div>'+
        '<span class="growth '+gCls+'">'+(m.growth==null?'النمو —':gTxt)+'</span><span class="plus">+</span></div>'+
        '<div class="mval num">'+fmt(m.val)+'<small>د.ع</small></div>'+
        '<div class="mmeta"><span>الكمية <b class="num">'+fmt(m.qty)+'</b> علبة</span>'+
          '<span>الشيبمنتات <b class="num">'+fmt(m.trucks)+'</b></span>'+
          '<span>متوسط العلبة <b class="num">'+fmt(mAvg)+'</b> د.ع</span></div>'+
      '</button>'+
      '<div class="mbody">'+daysHTML(m)+'</div></div>';
  }
  html+='</div>';
  html+='<p class="note">النمو السنوي يظهر «—» لحد ما تتوفر بيانات نفس الشهور من السنة السابقة؛ أول ما تتحمّل سنة 2025 يتحسب تلقائياً. الشيبمنتات = عدد مستندات التسليم المميزة. الكميات بالعلبة كما هي في SAP بدون تحويل.</p>';
  box.innerHTML=html;

  // bind
  var heads=box.querySelectorAll('.mhead');
  for(var h=0;h<heads.length;h++){
    heads[h].addEventListener('click',function(){
      var k=this.getAttribute('data-k');
      if(state.open[k]) delete state.open[k]; else state.open[k]=1;
      var card=this.parentNode; card.classList.toggle('open');
    });
  }
  var cb=el('clearBtn'); if(cb) cb.addEventListener('click',clearData);
}
function daysHTML(m){
  var keys=Object.keys(m.days).sort();
  if(!keys.length) return '<div class="drow">لا توجد بيانات</div>';
  var h='<div class="drow dhead"><div>اليوم</div><div class="v">القيمة (د.ع)</div><div class="q">الكمية</div><div class="t">شيبمنت</div></div>';
  for(var i=0;i<keys.length;i++){
    var dk=keys[i], d=m.days[dk];
    var dt=new Date(Date.UTC(m.y,m.mi,+dk));
    h+='<div class="drow"><div class="d">'+dk+'<em>'+WD[dt.getUTCDay()]+'</em></div>'+
      '<div class="v num">'+fmt(d.val)+'</div>'+
      '<div class="q num">'+fmt(d.qty)+'</div>'+
      '<div class="t num">'+Object.keys(d.docs).length+'</div></div>';
  }
  return h;
}
function esc(s){ return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }

/* ---------- actions ---------- */
async function loadStored(){
  try{
    var rec=await dbGet('data');
    if(rec&&rec.rows&&rec.rows.length){ DATA=rec; return true; }
  }catch(e){}
  return false;
}
function openCurrentMonth(){
  if(!DATA) return;
  var a=agg(state.channel);
  if(a.months.length){ state.open[a.months[0].key]=1; }
}
async function boot(){
  var ok=false;
  try{ ok=await loadStored(); }catch(e){ ok=false; }
  if(!ok && typeof SEED!=='undefined' && SEED){ DATA=SEED; }
  if(DATA){ openCurrentMonth(); render(); }
  else { DATA=null; render(); }
  // theme
  var saved=null; try{ saved=localStorage.getItem('sd_theme'); }catch(e){}
  if(saved) document.documentElement.setAttribute('data-theme',saved);
}
async function handleFile(file){
  el('loading').style.display='flex';
  try{
    var aoa;
    if(/\.csv$/i.test(file.name)||file.type==='text/csv'||file.type==='text/plain'){
      var txt=await file.text();
      aoa=parseCSV(txt);
    }else{
      if(typeof XLSX==='undefined') throw new Error('قارئ Excel لم يُحمّل.');
      var buf=await file.arrayBuffer();
      var wb=XLSX.read(buf,{type:'array',cellDates:true});
      var ws=wb.Sheets[wb.SheetNames[0]];
      aoa=XLSX.utils.sheet_to_json(ws,{header:1,raw:true,defval:null,blankrows:false});
    }
    var data=buildFromAOA(aoa);
    data.meta.fileName=file.name;
    data.meta.savedAt=Date.now();
    DATA=data; state.open={};
    try{ await dbSet('data',data); }catch(e){ try{ localStorage.setItem('sd_data',JSON.stringify(data)); }catch(e2){} }
    openCurrentMonth(); render();
    toast('تم تحليل الملف: '+fmt(data.rows.length)+' سطر');
  }catch(err){
    toast('تعذر قراءة الملف: '+(err&&err.message?err.message:err));
    console.error(err);
  }finally{ el('loading').style.display='none'; }
}
async function clearData(){
  if(!confirm('مسح البيانات المحفوظة من هذا المتصفح؟')) return;
  try{ await dbDel('data'); }catch(e){}
  try{ localStorage.removeItem('sd_data'); }catch(e){}
  DATA=(typeof SEED!=='undefined'&&SEED)?SEED:null;
  state.open={}; if(DATA) openCurrentMonth(); render();
  toast('تم المسح');
}
function bindUI(){
  el('fileInput').addEventListener('change',function(){ if(this.files&&this.files[0]) handleFile(this.files[0]); this.value=''; });
  el('pickBtn').addEventListener('click',function(){ el('fileInput').click(); });
  el('pickBtn2').addEventListener('click',function(){ el('fileInput').click(); });
  el('channel').addEventListener('change',function(){ state.channel=this.value; render(); });
  el('refreshBtn').addEventListener('click',async function(){
    var b=this; b.classList.add('spin'); setTimeout(function(){b.classList.remove('spin');},700);
    var had=DATA;
    var ok=false; try{ ok=await loadStored(); }catch(e){}
    if(!ok&&typeof SEED!=='undefined'&&SEED) DATA=SEED;
    if(DATA){ if(!had) openCurrentMonth(); render(); toast('تم التحديث'); }
    else { toast('لا توجد بيانات محفوظة بعد'); }
  });
  function themeGlyph(){
    var cur=document.documentElement.getAttribute('data-theme');
    if(!cur) cur=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
    el('themeBtn').textContent=(cur==='dark'?'☀':'☾');
  }
  themeGlyph();
  el('themeBtn').addEventListener('click',function(){
    var cur=document.documentElement.getAttribute('data-theme');
    if(!cur) cur=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
    var nxt=cur==='dark'?'light':'dark';
    document.documentElement.setAttribute('data-theme',nxt);
    try{ localStorage.setItem('sd_theme',nxt); }catch(e){}
    themeGlyph();
  });
}
document.addEventListener('DOMContentLoaded',function(){ bindUI(); boot(); });
})();
