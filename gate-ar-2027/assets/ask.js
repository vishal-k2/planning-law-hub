
(()=>{
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const LS={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:v}catch(e){return d}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
const UC={GA:"#5f6672","A.1":"#2f6fdb","A.2":"#23804a","A.3":"#7b3fb5","A.4":"#b85a0e",B1:"#c8283a",B2:"#0c7678"};const ucol=c=>!c?"var(--ink)":UC[c]||UC[String(c).split(".")[0]]||"var(--ink)";
const KIND={g:"Study guide",p:"Solved past paper",n:"Numericals",c:"Trainer card",b:"Past question"};

/* ---------- search ---------- */
const STOP=new Set("a an the of to in on for and or is are was were be been being it its this that these those what which who whom whose why how when where do does did can could should would will shall may might must i me my we our you your he she they them their there here with without by from as at into about between under over than then so if not no yes also any all each both more most other some such only own same too very just one two explain tell meaning mean means define definition difference differentiate between vs versus discuss write note notes short give example examples concept please".split(" "));
const SYN={far:"floor area ratio",fsi:"floor area ratio",tdr:"transferable development rights",nbc:"national building code",urdpfi:"urban regional development plans formulation implementation guidelines",gis:"geographic information system",rs:"remote sensing",ndvi:"normalised difference vegetation index",lca:"life cycle assessment",bim:"building information modelling",cad:"computer aided design",pert:"programme evaluation review technique",cpm:"critical path method",eia:"environmental impact assessment",sez:"special economic zone",tod:"transit oriented development",brt:"bus rapid transit",brts:"bus rapid transit",mrts:"mass rapid transit",pcu:"passenger car unit",los:"level of service",phf:"peak hour factor",ppp:"public private partnership",vgf:"viability gap funding",npv:"net present value",irr:"internal rate of return",bcr:"benefit cost ratio",rera:"real estate regulation development",pmay:"pradhan mantri awas yojana",amrut:"atal mission rejuvenation urban transformation",ulb:"urban local body",sdg:"sustainable development goals",ndc:"nationally determined contribution",ecbc:"energy conservation building code",griha:"green rating integrated habitat assessment",leed:"leadership energy environmental design",hvac:"heating ventilation air conditioning",rcc:"reinforced cement concrete",nrc:"noise reduction coefficient",rt:"reverberation time",df:"daylight factor",dpc:"damp proof course",asi:"archaeological survey india",amasr:"ancient monuments archaeological sites remains act",whs:"world heritage site",cbd:"central business district",ud:"urban design",tp:"town planning",tps:"town planning scheme",lp:"land pooling",ews:"economically weaker section",lig:"low income group",hig:"high income group",mig:"middle income group",ai:"artificial intelligence",ml:"machine learning",sql:"structured query language",ui:"user interface",ux:"user experience",mcq:"multiple choice",nat:"numerical answer type"};
const norm=s=>String(s).toLowerCase().replace(/(\d+)\s*\(\s*([a-z])\s*\)/g,"$1$2").replace(/[’'`]/g,"");
function stem(w){if(w.length>4&&w.endsWith("ies"))return w.slice(0,-3)+"y";if(w.length>5&&w.endsWith("ing"))return w.slice(0,-3);if(w.length>4&&w.endsWith("ed"))return w.slice(0,-2);if(w.length>3&&w.endsWith("s")&&!w.endsWith("ss")&&!w.endsWith("us")&&!w.endsWith("is"))return w.slice(0,-1);return w}
const toks=s=>norm(s).split(/[^a-z0-9]+/).filter(w=>w&&!STOP.has(w)).map(stem);
function qtoks(s){const out=new Set(),main=new Set();for(const w of norm(s).split(/[^a-z0-9]+/).filter(Boolean)){if(SYN[w])for(const x of toks(SYN[w]))out.add(x);if(!STOP.has(w)){const st=stem(w);out.add(st);main.add(st)}}return{all:[...out],main:[...main]}}
let KB=null,IDX=null;
function build(){const docs=[];for(const d of KB.docs)docs.push(d);
 KB.cards.forEach(c=>docs.push({k:"c",un:c[0],t:c[1],x:c[2]}));KB.blanks.forEach(b=>docs.push({k:"b",un:b[0],t:b[1],x:b[1],src:b[3],u:b[4]}));
 const df=new Map();let tot=0;
 for(const d of docs){const tf=new Map(),tt=toks(d.t),bt=toks(d.x);for(const w of tt)tf.set(w,(tf.get(w)||0)+2.5);for(const w of bt)tf.set(w,(tf.get(w)||0)+1);d.tf=tf;d.len=tt.length*2.5+bt.length;tot+=d.len;for(const w of tf.keys())df.set(w,(df.get(w)||0)+1);
  }
 IDX={docs,N:docs.length,df,avg:tot/docs.length}}
function search(q){const Q=qtoks(q),qt=Q.all;const{docs,N,df,avg}=IDX;const res=[];
 for(const d of docs){let s=0,hit=0,mh=0;for(const w of qt){const f=d.tf.get(w);if(!f)continue;hit++;if(Q.main.includes(w))mh++;const n=df.get(w);s+=Math.log(1+(N-n+.5)/(n+.5))*f*2.2/(f+1.2*(.25+.75*d.len/avg))}
  if(s>0){const cov=Q.main.length?mh/Q.main.length:hit/qt.length;res.push({d,s:s*(.4+cov),cov})}}
 res.sort((a,b)=>b.s-a.s);return{Q,res}}
function sentences(x){const out=[];for(const ln of x.split("\n")){if(ln.length<260||/\|/.test(ln))out.push(ln);else out.push(...ln.split(/(?<=[.;?!])\s+(?=[A-Z(•"“])/))}return out.filter(Boolean)}
function hl(s,set){return esc(s).replace(/[A-Za-z0-9()]+/g,w=>set.has(stem(norm(w).replace(/[()]/g,"")))&&!STOP.has(norm(w))?`<mark>${w}</mark>`:w)}
function excerpt(d,Q,n){const set=new Set(Q.all);const ss=sentences(d.x);const sc=ss.map((s,i)=>{const t=new Set(toks(s));let h=0;for(const w of set)if(t.has(w))h++;return{i,h}});
 const hdr=s=>/^[^|]{0,28}(\|[^|]{0,28}){1,3}$/.test(s);const pick=sc.filter(o=>o.h>0&&!(hdr(ss[o.i])&&sc.some(x=>x.h>0&&!hdr(ss[x.i])))).sort((a,b)=>b.h-a.h||a.i-b.i).slice(0,n).sort((a,b)=>a.i-b.i);const use=pick.length?pick:sc.slice(0,Math.min(n,2));return{html:use.map(o=>`<p>${hl(ss[o.i],set)}</p>`).join(""),text:use.map(o=>ss[o.i]).join(" ")}}
function context(d,Q,max){const set=new Set(Q.all);const ss=sentences(d.x);const sc=ss.map((s,i)=>{const t=new Set(toks(s));let h=0;for(const w of set)if(t.has(w))h++;return{i,h,s}});
 const keep=new Set();for(const o of [...sc].sort((a,b)=>b.h-a.h)){if(o.h===0)break;keep.add(o.i);if(o.i>0)keep.add(o.i-1);if(o.i+1<ss.length)keep.add(o.i+1);let len=0;for(const k of keep)len+=ss[k].length;if(len>max)break}
 if(!keep.size)ss.forEach((_,i)=>keep.add(i));let out="";for(const i of [...keep].sort((a,b)=>a-b)){if(out.length+ss[i].length>max)break;out+=ss[i]+"\n"}return out.trim()}

/* ---------- AI ---------- */
function prompts(q,mode,notes,wiki){
 const sys="You help a student prepare for GATE 2027 Architecture and Planning (AR), an Indian national entrance exam with MCQ, MSQ and numerical questions. The student started from zero. Answer the doubt from the NOTES first: they are this study site's lessons, solved numericals and solved past papers. Rules: (1) Plain, simple English. (2) Use facts from the NOTES and cite them inline like [N1] or [N2]. (3) If the NOTES do not cover part of the doubt, you may use the WEB extract (cite [W]) or well-established general knowledge, and begin that sentence with 'Beyond notes:'. (4) Never invent names, years, code clauses or numbers; if you are not sure, say what to check. (5) No greeting, no preamble, no closing offer. "+
 (mode==="zero"?"Format: explain from zero for a beginner in about 250 words: one bold sentence that answers the doubt; then what it means in everyday words; then a short example from Indian architecture or planning; then 3 bullet points to remember; end with one line that starts with 'GATE tip:'.":mode==="solve"?"Format: if the doubt is a numerical, list the given data, the formula, then numbered steps with units, and a bold final answer with units; then one line on the usual trap. If it is not a numerical, give a worked example question with its answer and the reasoning. Keep it under 250 words.":"Format: one bold sentence that answers the doubt directly, then 3 to 6 short bullet points, then one line that starts with 'GATE tip:'.");
 let u="Doubt: "+q+"\n\nNOTES:\n";notes.forEach((n,i)=>{u+=`[N${i+1}] ${n.d.t} (${n.label})\n${n.ctx}\n\n`});
 if(wiki)u+=`WEB (Wikipedia, ${wiki.title}):\n${wiki.extract}\n`;else u+="WEB: none.\n";
 return{sys,user:u}}
async function aiFree(sys,user){const r=await fetch("https://text.pollinations.ai/openai",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:[{role:"system",content:sys},{role:"user",content:user}]})});
 if(r.status===402||r.status===429){const e=new Error("busy");e.wait=+(r.headers.get("Retry-After")||30)||30;throw e}
 if(!r.ok)throw new Error("The free AI service did not answer (error "+r.status+").");const j=await r.json();const t=j&&j.choices&&j.choices[0]&&j.choices[0].message&&j.choices[0].message.content;if(!t)throw new Error("The free AI service sent an empty answer.");return t}
async function gemModel(key){let m=LS.get("pl-gem-model","");if(m)return m;const r=await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key="+encodeURIComponent(key));const j=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error((j.error&&j.error.message)||"Google did not accept this key.");
 const ver=n=>{const x=/gemini-(\d+(?:\.\d+)?)/.exec(n);return x?+x[1]:0};
 const c=(j.models||[]).filter(x=>(x.supportedGenerationMethods||[]).includes("generateContent")&&/gemini-[\d.]+-flash/.test(x.name)&&!/(lite|tts|live|image|audio|transcribe|embed|exp)/.test(x.name));
 c.sort((a,b)=>(ver(b.name)-ver(a.name))||(/preview/.test(a.name)-/preview/.test(b.name)));if(!c.length)throw new Error("No Gemini Flash model is open to this key.");m=c[0].name;LS.set("pl-gem-model",m);return m}
async function aiGem(sys,user){const key=LS.get("pl-gem-key","");if(!key)throw new Error("Add your Gemini key in AI answer settings first.");const model=await gemModel(key);
 const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/${model}:generateContent?key=${encodeURIComponent(key)}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({systemInstruction:{parts:[{text:sys}]},contents:[{role:"user",parts:[{text:user}]}],generationConfig:{temperature:0.3,maxOutputTokens:4096}})});
 const j=await r.json().catch(()=>({}));if(!r.ok){if(r.status===404)LS.del("pl-gem-model");if(r.status===429){const e=new Error("busy");e.wait=30;throw e}throw new Error((j.error&&j.error.message)||"Gemini error "+r.status)}
 const parts=(j.candidates&&j.candidates[0]&&j.candidates[0].content&&j.candidates[0].content.parts)||[];const t=parts.filter(p=>!p.thought).map(p=>p.text||"").join("");if(!t)throw new Error("Gemini sent an empty answer.");return t}

/* ---------- markdown (small and safe) ---------- */
function inline(s,nn){return esc(s).replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>").replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g,"$1<em>$2</em>")
 .replace(/\[(N\d+(?:\s*,\s*N\d+)*|W)\]/g,(m,g)=>g.split(/\s*,\s*/).map(x=>x==="W"?`<a class="cite" href="#wiki">Web</a>`:(+x.slice(1)<=nn?`<a class="cite" href="#n${x.slice(1)}">${x}</a>`:"")).join(""))
 .replace(/Beyond notes:?/g,'<span class="bn">Beyond notes</span>')}
function md(t,nn){const L=t.replace(/\r/g,"").split("\n");let h="",list=null,i=0;const close=()=>{if(list){h+=`</${list}>`;list=null}};
 while(i<L.length){let l=L[i];
  if(/^\s*\|.*\|\s*$/.test(l)){close();const rows=[];while(i<L.length&&/^\s*\|.*\|\s*$/.test(L[i])){rows.push(L[i]);i++}
   const cells=r=>r.trim().replace(/^\||\|$/g,"").split("|").map(c=>c.trim());const body=rows.filter(r=>!/^\s*\|?\s*:?-{2,}/.test(r));
   h+=`<div class="tw"><table>`+body.map((r,k)=>`<tr>${cells(r).map(c=>k===0?`<th>${inline(c,nn)}</th>`:`<td>${inline(c,nn)}</td>`).join("")}</tr>`).join("")+`</table></div>`;continue}
  let m;
  if(m=/^\s*#{1,4}\s+(.*)$/.exec(l)){close();h+=`<h3>${inline(m[1],nn)}</h3>`}
  else if(m=/^\s*[-*•]\s+(.*)$/.exec(l)){if(list!=="ul"){close();h+="<ul>";list="ul"}h+=`<li>${inline(m[1],nn)}</li>`}
  else if(m=/^\s*\d+[.)]\s+(.*)$/.exec(l)){if(list!=="ol"){close();h+="<ol>";list="ol"}h+=`<li>${inline(m[1],nn)}</li>`}
  else if(!l.trim()){close()}
  else{close();h+=`<p>${inline(l,nn)}</p>`}
  i++}
 close();return h}

/* ---------- web ---------- */
async function wiki(q){const s=toks(q).length?q.replace(/[?]/g,""):q;
 const r=await fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(s)}&srlimit=3&format=json&origin=*`);if(!r.ok)return null;const j=await r.json();const hit=j.query&&j.query.search&&j.query.search[0];if(!hit)return null;
 const r2=await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hit.title.replace(/ /g,"_"))}`);if(!r2.ok)return null;const p=await r2.json();if(!p.extract)return null;
 return{title:p.title,extract:p.extract,url:(p.content_urls&&p.content_urls.desktop&&p.content_urls.desktop.page)||("https://en.wikipedia.org/wiki/"+encodeURIComponent(p.title)),img:p.thumbnail&&p.thumbnail.source}}
function webLinks(q){const g=s=>"https://www.google.com/search?q="+encodeURIComponent(s);
 return[["YouTube","GATE AR videos","https://www.youtube.com/results?search_query="+encodeURIComponent(q+" GATE architecture")],["Google","the whole web",g(q+" GATE architecture planning")],["NPTEL","IIT lecture notes and videos",g(q+" site:nptel.ac.in")],["URDPFI and NBC","Indian planning and building codes",g(q+" URDPFI OR \"National Building Code\"")],["Wikipedia","encyclopedia","https://en.wikipedia.org/w/index.php?search="+encodeURIComponent(q)],["Google Images","pictures of buildings and plans","https://www.google.com/search?tbm=isch&q="+encodeURIComponent(q)]]
  .map(([t,s,u])=>`<a href="${u}" target="_blank" rel="noopener">${esc(t)}<small>${esc(s)}</small></a>`).join("")}

/* ---------- page ---------- */
let mode=LS.get("gate-ask-mode","short"),busy=false,lastQ="",runId=0,cool=0;
const prov=()=>LS.get("pl-ask-ai","free");
function paintMode(){for(const b of $("mode").children)b.setAttribute("aria-checked",b.dataset.m===mode)}
$("mode").addEventListener("click",e=>{const b=e.target.closest("[data-m]");if(!b)return;mode=b.dataset.m;LS.set("gate-ask-mode",mode);paintMode();if(lastQ)ask(lastQ)});
paintMode();
const EX=["Radburn vs neighbourhood unit","What is Sabine's formula?","Explain the Greenshields model","What is TDR?","Burra Charter vs Venice Charter","How do I calculate FAR and ground coverage?","What is NDVI?","PERT vs CPM"];
function recent(){try{return JSON.parse(LS.get("gate-ask-recent","[]"))}catch(e){return[]}}
function paintChips(){const r=recent();$("ex").innerHTML=(r.length?`<span class="lab">Recent</span>`+r.slice(0,4).map(x=>`<button type="button" class="chip" data-q="${esc(x)}">${esc(x)}</button>`).join(""):"")+`<span class="lab">Try</span>`+EX.filter(x=>!r.includes(x)).slice(0,r.length?4:6).map(x=>`<button type="button" class="chip" data-q="${esc(x)}">${esc(x)}</button>`).join("")}
$("ex").addEventListener("click",e=>{const b=e.target.closest("[data-q]");if(!b)return;$("q").value=b.dataset.q;ask(b.dataset.q)});
$("f").addEventListener("submit",e=>{e.preventDefault();const q=$("q").value.trim();if(q)ask(q)});
$("q").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();$("f").requestSubmit()}});

function srcCard(r,Q,i){const d=r.d;const ex=excerpt(d,Q,3);return`<article class="src" id="n${i}"><div class="kind"><i style="background:${ucol(d.un)}"></i>${i?`<span class="cite">N${i}</span>`:""}${esc(d.s||KIND[d.k])}</div><h3><a href="${d.u}">${esc(d.t)}</a></h3><div class="ex">${ex.html}</div><a class="go2" href="${d.u}">${d.k==="p"?"Open the question":d.k==="n"?"Open the solved numericals":"Read the full lesson"}</a></article>`}

async function ask(q){
 if(!KB){$("out").innerHTML=`<p class="wait"><span class="spin"></span>Loading the notes…</p>`;await ready;}
 lastQ=q;const my=++runId;
 const r=recent().filter(x=>x!==q);r.unshift(q);LS.set("gate-ask-recent",JSON.stringify(r.slice(0,8)));paintChips();
 try{const u=new URL(location.href);u.searchParams.set("q",q);history.replaceState(null,"",u)}catch(e){}
 const{Q,res}=search(q);
 const sec=res.filter(x=>"gnp".includes(x.d.k)).slice(0,4);
 const cards=res.filter(x=>x.d.k==="c"&&x.cov>=.5).slice(0,2);
 const blanks=res.filter(x=>x.d.k==="b"&&x.cov>=.5).slice(0,4);
 const vids=[];
 const top=res[0];const weak=!top||top.cov<.5||(sec[0]?sec[0].cov<.5:true);
 const notes=[];for(const x of sec.slice(0,weak?2:4))notes.push({d:x.d,label:x.d.s,ctx:context(x.d,Q,1100)});
 for(const x of cards)notes.push({d:x.d,label:"Flashcard",ctx:x.d.t+" "+x.d.x});
 const ai=prov();
 let h=`<section class="blk" id="answer"><h2>Answer</h2><div class="ans" id="ans">`+(ai==="off"?`<p class="note" style="margin:0">AI answers are off. The matching notes are below.</p>`:`<p class="wait"><span class="spin"></span><span id="st">Writing the answer from the lessons…</span></p>`)+`</div></section>`;
 if(weak)h+=`<p class="weak"><b>The lessons don't cover this well.</b> ${res.length?"The closest notes are below. ":""}${ai==="off"?"":"The answer also uses Wikipedia. "}Further down: the Wikipedia summary and searches on YouTube, NPTEL and the web.</p>`;
 if(cards.length)h+=`<section class="blk"><h2>Quick answer from the trainer</h2>`+cards.map((x,i)=>`<div class="quick" id="n${sec.length+i+1}"><div class="q"><span class="cite">N${sec.length+i+1}</span> ${esc(x.d.t)}</div><div class="a">${esc(x.d.x)}</div></div>`).join("")+`</section>`;
 if(sec.length)h+=`<section class="blk"><h2>From the lessons <span class="n">${sec.length} best match${sec.length>1?"es":""}</span></h2>`+sec.map((x,i)=>srcCard(x,Q,i+1)).join("")+`</section>`;
 else h+=`<section class="blk"><h2>From the lessons</h2><p class="empty">Nothing in the lessons matches this question. Try other words, or use the internet links below.</p></section>`;
 if(blanks.length)h+=`<section class="blk"><h2>Past GATE questions on this</h2><div class="src">`+blanks.map(x=>`<div class="blank" style="margin:0 0 8px"><span class="pill">${esc(x.d.src)}</span> <a href="${x.d.u}">${esc(x.d.t)}</a></div>`).join("")+`</div></section>`;
 if(vids.length)h+=`<section class="blk"><h2>Watch</h2>`+vids.map(x=>srcCard(x,Q,0)).join("")+`</section>`;
 h+=`<section class="blk" id="web"><h2>From the internet</h2><div id="wiki"></div><div class="web">${webLinks(q)}</div><p class="note">NPTEL and the codes open as a Google search limited to those sources.</p></section>`;
 $("hint")&&$("hint").remove();$("out").innerHTML=h;
 if(innerWidth<700)$("answer").scrollIntoView({behavior:"smooth",block:"start"});
 let w=null;
 const wikiP=(weak||!sec.length)?wiki(q).catch(()=>null):Promise.resolve(null);
 wikiP.then(x=>{if(my!==runId)return;w=x;paintWiki(x,weak)});
 if(ai==="off")return;
 w=await wikiP;if(my!==runId)return;
 const P=prompts(q,mode,notes,w);
 const used=`<p class="note">Sources: ${notes.length?notes.map((n,i)=>`<a class="cite" href="#n${i+1}">N${i+1}</a> ${esc(n.d.t)}`).join(" · "):"none from the lessons"}${w?` · <a class="cite" href="#wiki">Web</a> Wikipedia: ${esc(w.title)}`:""}</p>`;
 await runAI(P,my,used,0)}
function paintWiki(x,weak){const el=$("wiki");if(!el)return;
 if(x)el.innerHTML=`<div class="wiki" id="wikic">${x.img?`<img src="${esc(x.img)}" alt="" loading="lazy">`:""}<div><div class="kind" style="font-size:13px;font-weight:600;color:var(--mute)">Wikipedia</div><b>${esc(x.title)}</b><p style="margin:4px 0 6px">${esc(x.extract)}</p><a href="${esc(x.url)}" target="_blank" rel="noopener">Read on Wikipedia</a></div></div>`;
 else if(!weak)el.innerHTML=`<p><button type="button" class="btn" id="wbtn">Show the Wikipedia summary</button></p>`;
 else el.innerHTML="";
 const b=$("wbtn");if(b)b.onclick=async()=>{b.disabled=true;b.textContent="Looking it up…";const y=await wiki(lastQ).catch(()=>null);if(y)paintWiki(y,true);else el.innerHTML=`<p class="note">Wikipedia has no page for this. Try the links below.</p>`}}
async function runAI(P,my,used,tries){
 const el=$("ans");const ai=prov();const st=$("st");
 const now=Date.now();if(ai==="free"&&cool>now){await countdown(Math.ceil((cool-now)/1000),my);if(my!==runId)return}
 try{const t=ai==="gemini"?await aiGem(P.sys,P.user):await aiFree(P.sys,P.user);if(my!==runId)return;
  const nn=(P.user.match(/^\[N\d+\]/gm)||[]).length;
  el.innerHTML=`<div class="who"><b>${mode==="zero"?"Explained from zero":mode==="solve"?"Step by step":"Answer"}</b><span class="pill">${ai==="gemini"?"Gemini":"Free AI"}, from the lessons</span></div><div class="md">${md(t,nn)}</div>${used}<div class="acts"><button type="button" class="btn" id="copy">Copy answer</button><button type="button" class="btn" id="again">Write it again</button></div>`;
  el.dataset.text=t.replace(/\[(N\d+|W)\]/g,"").replace(/\*\*/g,"");
  $("copy").onclick=()=>{navigator.clipboard&&navigator.clipboard.writeText(el.dataset.text).then(()=>{$("copy").textContent="Copied"},()=>{})};
  $("again").onclick=()=>{el.innerHTML=`<p class="wait"><span class="spin"></span><span id="st">Writing it again…</span></p>`;runAI(P,my,used,0)};
 }catch(e){if(my!==runId)return;
  if(e.wait&&tries<2){cool=Date.now()+e.wait*1000;await countdown(e.wait,my);if(my===runId)return runAI(P,my,used,tries+1);return}
  const other=ai==="gemini"?"free":(LS.get("pl-gem-key","")?"gemini":"");
  el.innerHTML=`<p><b>The AI answer didn't come through.</b> ${esc(e.message||"Network error.")}</p><p class="note">The lessons below still answer most doubts.</p><div class="acts"><button type="button" class="btn dark" id="retry">Try again</button>${other?`<button type="button" class="btn" id="swap">Use ${other==="free"?"the free AI":"my Gemini key"}</button>`:""}</div>`;
  $("retry").onclick=()=>{el.innerHTML=`<p class="wait"><span class="spin"></span><span id="st">Trying again…</span></p>`;runAI(P,my,used,0)};
  if($("swap"))$("swap").onclick=()=>{LS.set("pl-ask-ai",other);paintSet();el.innerHTML=`<p class="wait"><span class="spin"></span><span id="st">Writing the answer…</span></p>`;runAI(P,my,used,0)}}}
function countdown(s,my){return new Promise(res=>{let n=s;const tick=()=>{if(my!==runId)return res();const st=$("st");if(st)st.textContent=`The AI is busy. Trying again in ${n} s…`;if(n--<=0)return res();setTimeout(tick,1000)};tick()})}

/* ---------- settings ---------- */
function paintSet(){const p=prov();for(const r of document.querySelectorAll("input[name=ai]"))r.checked=r.value===p;$("gem").hidden=p!=="gemini";$("gkey").value=LS.get("pl-gem-key","")?"••••••••••••":""}
document.querySelectorAll("input[name=ai]").forEach(r=>r.addEventListener("change",()=>{LS.set("pl-ask-ai",r.value);paintSet()}));
$("gsave").onclick=async()=>{const v=$("gkey").value.trim();if(!v||/^•+$/.test(v))return;LS.set("pl-gem-key",v);LS.del("pl-gem-model");$("gmsg").textContent="Checking the key…";
 try{const m=await gemModel(v);$("gmsg").textContent="Key saved. Answers will use "+m.replace("models/","")+".";$("gkey").value="••••••••••••"}catch(e){$("gmsg").textContent="Saved, but Google said: "+e.message}};
$("gdel").onclick=()=>{LS.del("pl-gem-key");LS.del("pl-gem-model");LS.set("pl-ask-ai","free");paintSet();$("gmsg").textContent="Key removed. Answers use the free AI."};
paintSet();paintChips();

const ready=fetch("data/kb.json").then(r=>r.json()).then(j=>{KB=j;build()}).catch(()=>{$("out").innerHTML=`<p>The lessons could not load. Check your connection and reload the page.</p>`});
const q0=new URLSearchParams(location.search).get("q");if(q0){$("q").value=q0;ready.then(()=>ask(q0))}
})();
