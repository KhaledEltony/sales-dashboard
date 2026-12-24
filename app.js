(function(){
'use strict';
var MONTHS_AR=['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
var WD=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
var CH={all:'الكل',obour:'العبور',direct:'بيع مباشر',retail:'بيع قطاعي'};
var CHCODE={obour:0,direct:1,retail:2};
var CATS=['تمرية','بسكويت محشي وريو','كرواسون','كيك','نودلز','شعيرية','باستا','غير مصنف'];
var DATA=null, VIEW=null, state={channel:'all',open:{},cats:[]};

/* ---------- helpers ---------- */
function fmt(n){ if(n==null||isNaN(n)) return '—'; return Math.round(n).toLocaleString('en-US'); }
function pct(x){ return (x>=0?'+':'−')+Math.abs(x).toFixed(1)+'%'; }
function pct0(x){ return (x>=0?'+':'−')+Math.abs(x).toFixed(0)+'%'; }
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
  price:['unitpriceindoc','unitprice','price'],
  item:['itemcode','item','itemno'],
  itemname:['itemname','description'],
  itemcat:['itemcategory','category','itemgroupname']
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
function catIndex(code,name,catText){
  var t=String(catText||'').trim();
  if(t){ var i=CATS.indexOf(t); if(i>=0) return i; }
  var c=String(code||'').toUpperCase(), n=String(name||'');
  if(c.indexOf('FG')!==0) return CATS.length-1;
  var g=parseInt(c.charAt(2),10), num=parseInt(c.replace(/[^0-9]/g,''),10);
  if(isNaN(g)) return CATS.length-1;
  if(g===1) return (num>=10011&&num<=10014)?CATS.length-1:CATS.indexOf('تمرية');
  if(g===2) return CATS.indexOf('بسكويت محشي وريو');
  if(g===3) return CATS.indexOf('كرواسون');
  if(g===4) return CATS.indexOf('كيك');
  if(g===5) return CATS.indexOf('نودلز');
  if(g===6) return (/شعرية/.test(n)||/VERMICELLI/i.test(n)||/VERMICELLI/i.test(c))?CATS.indexOf('شعيرية'):CATS.indexOf('باستا');
  return CATS.length-1;
}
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
      cPr=findCol(hdr,ALIAS.price), cItem=findCol(hdr,ALIAS.item), cItemN=findCol(hdr,ALIAS.itemname),
      cItemC=findCol(hdr,ALIAS.itemcat);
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
    var cat=catIndex(cItem>=0?row2[cItem]:'', cItemN>=0?row2[cItemN]:'', cItemC>=0?row2[cItemC]:'');
    rows.push([di,doi,CHCODE[ch],qty,Math.round(val*100)/100,cat]);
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
  var months={}, tot={val:0,qty:0,docs:{},n:0}, byYM={}, dayVal={};
  for(var i=0;i<DATA.rows.length;i++){
    var r=DATA.rows[i];
    if(use!==null&&r[2]!==use) continue;
    if(state.cats.length&&state.cats.indexOf(r[5])<0) continue;
    var ds=DATA.dates[r[0]], ym=ds.slice(0,7), dd=ds.slice(8,10);
    var m=months[ym]; if(!m){ m={val:0,qty:0,docs:{},days:{}}; months[ym]=m; }
    m.val+=r[4]; m.qty+=r[3]; m.docs[r[1]]=1;
    var d=m.days[dd]; if(!d){ d={val:0,qty:0,docs:{}}; m.days[dd]=d; }
    d.val+=r[4]; d.qty+=r[3]; d.docs[r[1]]=1;
    tot.val+=r[4]; tot.qty+=r[3]; tot.docs[r[1]]=1; tot.n++;
    byYM[ym]=(byYM[ym]||0)+r[4];
    dayVal[ds]=(dayVal[ds]||0)+r[4];
  }
  // growth vs previous day across the whole (filtered) series
  var dayKeys=Object.keys(dayVal).sort(), dayGrowth={};
  for(var k2=0;k2<dayKeys.length;k2++){
    if(k2===0){ dayGrowth[dayKeys[k2]]=null; continue; }
    var pv=dayVal[dayKeys[k2-1]];
    dayGrowth[dayKeys[k2]]= pv>0 ? ((dayVal[dayKeys[k2]]-pv)/pv*100) : null;
  }
  var list=[];
  for(var k in months){ if(!months.hasOwnProperty(k)) continue;
    var mo=months[k], y=+k.slice(0,4), mi=+k.slice(5,7)-1;
    list.push({key:k,y:y,mi:mi,val:mo.val,qty:mo.qty,trucks:Object.keys(mo.docs).length,
      days:mo.days,growth:null});
  }
  list.sort(function(a,b){ return a.key<b.key?-1:1; });
  // month growth vs previous month
  for(var i2=0;i2<list.length;i2++){
    if(i2===0) continue;
    var prev=list[i2-1].val;
    list[i2].growth = prev>0 ? ((list[i2].val-prev)/prev*100) : null;
  }
  list.sort(function(a,b){ return a.key<b.key?1:-1; });
  return {total:{val:tot.val,qty:tot.qty,trucks:Object.keys(tot.docs).length,lines:tot.n},
          months:list,byYM:byYM,dayGrowth:dayGrowth,dayVal:dayVal};
}

/* ---------- render ---------- */
function render(){
  var box=el('content');
  if(!DATA){ box.innerHTML=''; el('emptyState').style.display='block'; el('filebar').style.display='none'; return; }
  el('emptyState').style.display='none';
  var a=agg(state.channel); VIEW=a;
  if(el('catBtn')) el('catBtn').textContent=catLabel();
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
  // three headline cards: shipments, quantity, value
  html+='<div class="cards3">'+
    '<div class="bigcard"><span class="k">الشيبمنتات</span><span class="v num">'+fmt(a.total.trucks)+'</span><span class="u">مستند تسليم مميز</span></div>'+
    '<div class="bigcard"><span class="k">إجمالي الكمية</span><span class="v num">'+fmt(a.total.qty)+'</span><span class="u">علبة كما هي في SAP</span></div>'+
    '<div class="bigcard"><span class="k">إجمالي القيمة</span><span class="v num">'+fmt(a.total.val)+'</span><span class="u">دينار عراقي</span></div>'+
  '</div>';
  html+='<div class="hero">'+
    '<div class="sumhead"><h2>ملخص الفترة'+(state.channel==='all'?'':' — '+CH[state.channel])+'</h2><span class="period">'+esc(periodTxt)+'</span></div>'+
    '<div class="grid3">'+
      '<div class="mini"><span class="k">متوسط سعر العلبة</span><span class="v num">'+fmt(avg)+'</span><span class="s">د.ع</span></div>'+
      '<div class="mini"><span class="k">عدد السطور</span><span class="v num">'+fmt(a.total.lines)+'</span><span class="s">سطر صنف</span></div>'+
      '<div class="mini"><span class="k">النمو السنوي</span><span class="v num">'+(gTot==null?'—':pct(gTot))+'</span><span class="s">'+(gTot==null?'يحتاج بيانات 2025':'مقارنة بنفس الفترة')+'</span></div>'+
    '</div></div>';

  html+='<h2 class="sec">الشهور</h2><div class="pivot">'+
    '<div class="phead"><div class="mcell">الشهر</div><div class="n">شيبمنت</div><div class="n">الكمية</div><div class="n">القيمة (د.ع)</div><div class="n">النمو</div></div>';
  for(var mi=0;mi<a.months.length;mi++){
    var m=a.months[mi];
    var open=!!state.open[m.key];
    var gTxt=(m.growth==null)?'—':pct(m.growth);
    var gCls=(m.growth==null)?'':' '+(m.growth>=0?'up':'down');
    html+='<div class="mblock'+(open?' open':'')+'" data-k="'+m.key+'">'+
      '<button class="prow mrow" data-k="'+m.key+'">'+
        '<div class="mcell"><span class="cv">'+(open?'▾':'▸')+'</span>'+MONTHS_AR[m.mi]+' <span class="yr">'+m.y+'</span></div>'+
        '<div class="n num">'+fmt(m.trucks)+'</div>'+
        '<div class="n num">'+fmt(m.qty)+'</div>'+
        '<div class="n num val">'+fmt(m.val)+'</div>'+
        '<div class="n num gcell '+gCls+'">'+gTxt+'</div>'+
      '</button>'+
      '<div class="days">'+daysHTML(m)+'</div>'+
    '</div>';
  }
  html+='</div>';
  html+='<p class="note">النمو في صف الشهر مقارنة بالشهر السابق، وفي صف اليوم مقارنة باليوم السابق، وفي ملخص الفترة مقارنة بنفس الشهور من السنة السابقة (بيظهر «—» لحد ما تتوفر بيانات 2025). الشيبمنتات = عدد مستندات التسليم المميزة. الكميات بالعلبة كما هي في SAP بدون تحويل.</p>';
  box.innerHTML=html;

  // bind month toggle
  var rows=box.querySelectorAll('.mrow');
  for(var h=0;h<rows.length;h++){
    rows[h].addEventListener('click',function(){
      var k=this.getAttribute('data-k');
      var blk=this.parentNode;
      var on=blk.classList.toggle('open');
      if(on) state.open[k]=1; else delete state.open[k];
      var cv=this.querySelector('.cv'); if(cv) cv.textContent=on?'▾':'▸';
    });
  }
  var cb=el('clearBtn'); if(cb) cb.addEventListener('click',clearData);
}
function daysHTML(m){
  var keys=Object.keys(m.days).sort();
  if(!keys.length) return '<div class="prow"><div class="mcell">لا توجد بيانات</div></div>';
  var h='';
  for(var i=0;i<keys.length;i++){
    var dk=keys[i], d=m.days[dk];
    var iso=m.key+'-'+dk;
    var g=(VIEW&&VIEW.dayGrowth)?VIEW.dayGrowth[iso]:null;
    var gt=(g==null)?'—':pct0(g), gc=(g==null)?'':(g>=0?'up':'down');
    var label=dk+'/'+String(m.mi+1).padStart(2,'0')+'/'+String(m.y).slice(2);
    h+='<div class="prow drowp"><div class="mcell"><b class="num">'+label+'</b></div>'+
      '<div class="n num">'+Object.keys(d.docs).length+'</div>'+
      '<div class="n num">'+fmt(d.qty)+'</div>'+
      '<div class="n num val">'+fmt(d.val)+'</div>'+
      '<div class="n num gcell '+gc+'">'+gt+'</div></div>';
  }
  return h;
}
function esc(s){ return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }

/* ---------- actions ---------- */
async function loadStored(){
  try{
    var rec=await dbGet('data');
    if(rec&&rec.rows&&rec.rows.length&&rec.rows[0]&&rec.rows[0].length>=6){ DATA=rec; return true; }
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


/* ---------- categories + download ---------- */
function catLabel(){
  if(!state.cats.length) return 'كل الأصناف';
  if(state.cats.length===1) return CATS[state.cats[0]];
  return state.cats.length+' أصناف';
}
function buildCatPanel(){
  var p=el('catPanel'); if(!p) return;
  var h='';
  for(var i=0;i<CATS.length;i++){
    h+='<label class="catitem"><input type="checkbox" data-ci="'+i+'"'+(state.cats.indexOf(i)>=0?' checked':'')+'><span>'+CATS[i]+'</span></label>';
  }
  h+='<div class="catrow"><button class="mini2" id="catAll">الكل</button><button class="mini2" id="catClear">مسح</button></div>';
  p.innerHTML=h;
  var boxes=p.querySelectorAll('input[data-ci]');
  for(var j=0;j<boxes.length;j++){
    boxes[j].addEventListener('change',function(){
      var i=parseInt(this.getAttribute('data-ci'),10);
      var k=state.cats.indexOf(i);
      if(this.checked){ if(k<0) state.cats.push(i); } else if(k>=0){ state.cats.splice(k,1); }
      el('catBtn').textContent=catLabel();
      render();
    });
  }
  el('catAll').addEventListener('click',function(){ state.cats=[]; buildCatPanel(); el('catBtn').textContent=catLabel(); render(); });
  el('catClear').addEventListener('click',function(){ state.cats=[]; buildCatPanel(); el('catBtn').textContent=catLabel(); render(); });
}
function downloadCSV(){
  if(!DATA){ toast('اختار ملف الأول'); return; }
  var a=agg(state.channel);
  var rows=[['المستوى','الفترة','الشيبمنت','الكمية','القيمة (د.ع)','النمو %']];
  for(var i=0;i<a.months.length;i++){
    var m=a.months[i];
    rows.push(['شهر',MONTHS_AR[m.mi]+' '+m.y,m.trucks,m.qty,Math.round(m.val),m.growth==null?'':m.growth.toFixed(1)]);
    var ks=Object.keys(m.days).sort();
    for(var j=0;j<ks.length;j++){
      var dk=ks[j], d=m.days[dk], iso=m.key+'-'+dk, g=a.dayGrowth[iso];
      rows.push(['يوم',dk+'/'+String(m.mi+1).padStart(2,'0')+'/'+m.y,Object.keys(d.docs).length,d.qty,Math.round(d.val),g==null?'':g.toFixed(1)]);
    }
  }
  rows.push(['الإجمالي','',a.total.trucks,a.total.qty,Math.round(a.total.val),'']);
  var csv='\uFEFF'+rows.map(function(r){return r.map(function(c){var s=String(c==null?'':c);return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}).join(',');}).join('\r\n');
  var name='sales-'+((DATA.meta&&DATA.meta.to)||new Date().toISOString().slice(0,10))+'.csv';
  downloadBlob(new Blob([csv],{type:'text/csv;charset=utf-8'}),name);
  toast('تم تنزيل '+name);
}

/* ---------- share image ---------- */
function roundRect(x,rx,ry,rw,rh,r){
  if(x.roundRect){ x.beginPath(); x.roundRect(rx,ry,rw,rh,r); return; }
  x.beginPath();
  x.moveTo(rx+r,ry); x.lineTo(rx+rw-r,ry); x.quadraticCurveTo(rx+rw,ry,rx+rw,ry+r);
  x.lineTo(rx+rw,ry+rh-r); x.quadraticCurveTo(rx+rw,ry+rh,rx+rw-r,ry+rh);
  x.lineTo(rx+r,ry+rh); x.quadraticCurveTo(rx,ry+rh,rx,ry+rh-r);
  x.lineTo(rx,ry+r); x.quadraticCurveTo(rx,ry,rx+r,ry); x.closePath();
}
function fitFont(x,text,maxW,weight,size,family){
  var s=size;
  do{ x.font=weight+' '+s+'px '+family; if(x.measureText(text).width<=maxW) break; s-=2; }while(s>10);
  return s;
}
function buildShareImage(){
  var a=agg(state.channel); VIEW=a;
  if(el('catBtn')) el('catBtn').textContent=catLabel();
  var meta=DATA.meta||{};
  var ds=DATA.dates.slice().sort();
  var from=meta.from||ds[0], to=meta.to||ds[ds.length-1];
  var W=1080, rowsN=a.months.length, H=556+60+rowsN*58+80;
  var c=document.createElement('canvas'); c.width=W; c.height=H;
  var x=c.getContext('2d');
  var FAM='-apple-system,BlinkMacSystemFont,"SF Arabic","Segoe UI",Tahoma,Arial';
  x.fillStyle='#f2f2f7'; x.fillRect(0,0,W,H);
  x.direction='rtl'; x.textAlign='right'; x.textBaseline='alphabetic';
  x.fillStyle='#1c1c1e'; x.font='700 54px '+FAM; x.fillText('مبيعات الشيبمنتات', W-56, 108);
  x.fillStyle='#6e6e73'; x.font='400 28px '+FAM; x.fillText('تقرير المبيعات — من تصدير SAP', W-56, 156);
  x.fillText('من '+arDate(from)+' إلى '+arDate(to), W-56, 200);
  if(state.channel!=='all'){ x.fillStyle='#007aff'; x.font='600 28px '+FAM; x.fillText('القناة: '+CH[state.channel], W-56, 244); }
  // three cards
  var cy=286, chh=210, gap=24, cw=Math.floor((W-112-gap*2)/3);
  var items=[['الشيبمنتات',fmt(a.total.trucks),'مستند تسليم'],['إجمالي الكمية',fmt(a.total.qty),'علبة'],['إجمالي القيمة',fmt(a.total.val),'دينار عراقي']];
  for(var i=0;i<items.length;i++){
    var bx=W-56-cw-i*(cw+gap);
    roundRect(x,bx,cy,cw,chh,28); x.fillStyle='#ffffff'; x.fill();
    x.textAlign='center';
    x.fillStyle='#6e6e73'; x.font='600 25px '+FAM; x.fillText(items[i][0], bx+cw/2, cy+52);
    x.fillStyle='#1c1c1e'; fitFont(x,items[i][1],cw-36,'800',46,FAM); x.fillText(items[i][1], bx+cw/2, cy+132);
    x.fillStyle='#6e6e73'; x.font='500 21px '+FAM; x.fillText(items[i][2], bx+cw/2, cy+176);
    x.textAlign='right';
  }
  // table
  var ty=cy+chh+56, tw=W-112, colG=112, colV=272, colQ=192, colT=132;
  roundRect(x,56,ty,tw,60+rowsN*58,26); x.fillStyle='#ffffff'; x.fill();
  var xR=56+tw-24, xG=56+colG-16, xVal=56+colG+colV-16, xQty=56+colG+colV+colQ-16, xShip=56+colG+colV+colQ+colT-16;
  x.fillStyle='#6e6e73'; x.font='700 21px '+FAM; x.textAlign='right';
  x.fillText('الشهر', xR, ty+40);
  x.fillText('شيبمنت', xShip, ty+40);
  x.fillText('الكمية', xQty, ty+40);
  x.fillText('القيمة (د.ع)', xVal, ty+40);
  x.fillText('النمو', xG, ty+40);
  for(var j=0;j<rowsN;j++){
    var mm=a.months[j], ry=ty+60+j*58;
    if(j%2===1){ x.fillStyle='#f7f7fa'; x.fillRect(58,ry,tw-4,58); }
    x.fillStyle='#1c1c1e'; x.font='700 26px '+FAM;
    x.fillText(MONTHS_AR[mm.mi]+' '+mm.y, xR, ry+38);
    x.font='600 22px '+FAM; x.textAlign='right';
    x.fillText(fmt(mm.trucks), xShip, ry+38);
    x.fillText(fmt(mm.qty), xQty, ry+38);
    x.font='700 22px '+FAM;
    x.fillText(fmt(mm.val), xVal, ry+38);
    if(mm.growth==null){ x.fillStyle='#8e8e93'; x.font='600 20px '+FAM; x.fillText('—', xG, ry+38); }
    else { x.fillStyle = mm.growth>=0 ? '#1a9e4b' : '#d70015'; x.font='700 20px '+FAM; x.fillText(pct0(mm.growth), xG, ry+38); }
    x.fillStyle='#1c1c1e';
  }
  x.fillStyle='#8e8e93'; x.font='500 22px '+FAM; x.textAlign='center';
  x.fillText('تم إنشاء الصورة من صفحة مبيعات الشيبمنتات — '+arDate(to), W/2, H-34);
  return c;
}
function downloadBlob(blob,name){
  var url=URL.createObjectURL(blob);
  var a=document.createElement('a'); a.href=url; a.download=name;
  document.body.appendChild(a); a.click();
  setTimeout(function(){ URL.revokeObjectURL(url); if(a.parentNode) a.parentNode.removeChild(a); },1500);
}
function shareImage(){
  if(!DATA){ toast('اختار ملف الأول'); return; }
  try{
    var c=buildShareImage();
    var fname='مبيعات-الشيبمنتات-'+(DATA.meta&&DATA.meta.to?DATA.meta.to:'')+'.png';
    c.toBlob(function(blob){
      if(!blob){ toast('تعذر تكوين الصورة'); return; }
      var file=null;
      try{ file=new File([blob],fname,{type:'image/png'}); }catch(e){}
      if(file&&navigator.canShare&&navigator.canShare({files:[file]})&&navigator.share){
        navigator.share({files:[file],title:'مبيعات الشيبمنتات'}).catch(function(err){
          if(err&&err.name==='AbortError') return;
          downloadBlob(blob,fname); toast('نزّلت الصورة — ارفقها في واتساب');
        });
      }else{
        downloadBlob(blob,fname);
        toast('نزّلت الصورة — ارفقها في واتساب');
      }
    },'image/png');
  }catch(err){ console.error(err); toast('تعذر تكوين الصورة'); }
}

function bindUI(){
  el('fileInput').addEventListener('change',function(){ if(this.files&&this.files[0]) handleFile(this.files[0]); this.value=''; });
  el('pickBtn').addEventListener('click',function(){ el('fileInput').click(); });
  el('pickBtn2').addEventListener('click',function(){ el('fileInput').click(); });
  el('shareBtn').addEventListener('click',shareImage);
  el('dlBtn').addEventListener('click',downloadCSV);
  el('catBtn').addEventListener('click',function(e){
    e.stopPropagation();
    var p=el('catPanel');
    p.style.display = (p.style.display==='block')?'none':'block';
  });
  document.addEventListener('click',function(e){
    var p=el('catPanel'); if(!p||p.style.display!=='block') return;
    if(p.contains(e.target)||e.target.id==='catBtn') return;
    p.style.display='none';
  });
  buildCatPanel();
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
    el('themeBtn').textContent=(cur==='dark'?'☀️':'🌙');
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
window.buildShareImage=buildShareImage;
document.addEventListener('DOMContentLoaded',function(){ bindUI(); boot(); });
})();
