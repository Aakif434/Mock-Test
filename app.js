import {firebaseConfig} from './config.js';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {getFirestore,doc,getDoc,setDoc,collection,getDocs,deleteDoc} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import {getAuth,signInWithEmailAndPassword,signOut} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';

const fb=initializeApp(firebaseConfig), db=getFirestore(fb), auth=getAuth(fb);
const $=s=>document.querySelector(s), app=$('#app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const uid=()=>crypto.randomUUID();
const save=s=>localStorage.setItem('attempt',JSON.stringify(s));
const load=()=>JSON.parse(localStorage.getItem('attempt')||'null');
let test, tick;

async function getTest(){
  const d=await getDoc(doc(db,'tests','current'));
  return d.exists()?d.data():{id:uid(),title:'Mock Test',subject:'',instructions:'',fields:'Roll number, Class',questions:[]};
}
const head=()=>{$('#title').textContent=test.title+(test.subject?' – '+test.subject:'')};

/* ---------- Student ---------- */
function details(){
  clearInterval(tick);$('#timer').textContent='';head();
  const st=load();
  if(st&&st.testId===test.id) return st.done?thanks():quiz(st);
  const n=test.questions.length;
  if(!n){app.textContent='No test is available yet.';return}
  const fields=['Name',...test.fields.split(',').map(x=>x.trim()).filter(Boolean)];
  app.innerHTML=`<h2>Candidate details</h2><p>${n} questions, ${n} minutes. ${esc(test.instructions)}</p>
  <form>${fields.map((f,i)=>`<label>${esc(f)}<input name="f${i}" required maxlength="70"></label>`).join('')}<div class="row"><button>Start test</button></div></form>`;
  app.querySelector('form').onsubmit=e=>{e.preventDefault();
    const v=fields.map((f,i)=>e.target['f'+i].value.trim());
    if(!v[0])return;
    const s={testId:test.id,sid:uid(),name:v[0],details:Object.fromEntries(fields.map((f,i)=>[f,v[i]])),answers:{},i:0,end:Date.now()+n*60000};
    save(s);quiz(s)};
}
function quiz(s){
  head();
  const qs=test.questions;
  const draw=()=>{
    s.i=Math.min(s.i,qs.length-1);const q=qs[s.i],last=s.i===qs.length-1;
    app.innerHTML=`<p>Question ${s.i+1} of ${qs.length}</p><h3 style="white-space:pre-wrap">${esc(q.q)}</h3>
    ${q.options.map((o,k)=>o?`<label class="opt"><input type="radio" name="a" value="${k}" ${s.answers[q.id]===k?'checked':''}>${esc(o)}</label>`:'').join('')}
    <nav><button class="alt" id="back" ${s.i?'':'disabled'}>Back</button>${last?'<button id="sub">Submit</button>':'<button id="next">Next</button>'}</nav>`;
    app.querySelectorAll('[name=a]').forEach(r=>r.onchange=()=>{s.answers[q.id]=+r.value;save(s)});
    $('#back').onclick=()=>{s.i--;save(s);draw()};
    if(last)$('#sub').onclick=()=>confirm('Submit your test?')&&submit(s);
    else $('#next').onclick=()=>{s.i++;save(s);draw()};
  };
  const time=()=>{
    const t=Math.max(0,Math.ceil((s.end-Date.now())/1000));
    $('#timer').textContent=String(t/60|0).padStart(2,'0')+':'+String(t%60).padStart(2,'0');
    $('#timer').className=t<60?'low':'';
    if(!t)submit(s);
  };
  draw();tick=setInterval(time,500);time();
}
async function submit(s){
  clearInterval(tick);app.innerHTML='<p>Submitting… keep this screen open and stay online.</p>';
  try{
    await setDoc(doc(db,'subs',s.testId,'list',s.sid),{name:s.name,details:s.details,answers:s.answers,at:Date.now()});
    s.done=true;save(s);thanks();
  }catch(e){
    app.innerHTML='<p>Your test was not sent. Check your internet and try again, or tell your teacher.</p><button id="re">Try again</button>';
    $('#re').onclick=()=>submit(s);
  }
}
function thanks(){$('#timer').textContent='';app.innerHTML='<h2>Test submitted</h2><p>Your answers have been recorded.</p>'}

/* ---------- Teacher (tap the title 5 times) ---------- */
let taps=0;$('#title').onclick=()=>{if(++taps>4){taps=0;clearInterval(tick);$('#timer').textContent='';auth.currentUser?admin():login()}};
function login(){
  app.innerHTML=`<h2>Teacher sign in</h2><label>Email<input id="em" type="email"></label><label>Password<input id="pw" type="password"></label>
  <div class="row"><button id="go">Sign in</button><button class="alt" id="x">Cancel</button></div>`;
  $('#x').onclick=details;
  $('#go').onclick=()=>signInWithEmailAndPassword(auth,$('#em').value,$('#pw').value).then(admin,()=>alert('Wrong email or password'));
}
async function admin(){
  let key={};
  try{test=await getTest();const k=await getDoc(doc(db,'keys',test.id));if(k.exists())key=k.data().answers}
  catch(e){alert('Could not load. Check your internet and database rules.');return}
  const qs=test.questions;
  const draw=()=>{
    app.innerHTML=`<div class="row"><button id="scores">Scores</button><button class="alt" id="out">Sign out</button></div>
    ${[['title','Test title'],['subject','Subject'],['instructions','Instructions'],['fields','Extra candidate fields (comma separated)']].map(([f,l])=>`<label>${l}<input data-f="${f}" value="${esc(test[f])}"></label>`).join('')}
    ${qs.map((q,i)=>`<section><label>Question ${i+1}</label><textarea>${esc(q.q)}</textarea>
      ${[0,1,2,3].map(k=>`<label>Option ${'ABCD'[k]}</label><input value="${esc(q.options[k])}">`).join('')}
      <label>Correct answer</label><select>${[0,1,2,3].map(k=>`<option value="${k}" ${key[q.id]===k?'selected':''}>${'ABCD'[k]}</option>`).join('')}</select>
      <div class="row"><button class="del" data-d="${i}">Delete question</button></div></section>`).join('')}
    <div class="row"><button class="alt" id="add">Add question</button><button class="alt" id="new">Start new test</button></div>
    <nav><button class="alt" id="view">Student view</button><button id="save">Save test</button></nav>`;
    app.querySelectorAll('[data-f]').forEach(x=>{x.id='f_'+x.dataset.f;x.oninput=()=>test[x.dataset.f]=x.value});
    const readQ=()=>app.querySelectorAll('section').forEach((el,i)=>{
      qs[i].q=el.querySelector('textarea').value;
      qs[i].options=[...el.querySelectorAll('input')].map(x=>x.value.trim());
      key[qs[i].id]=+el.querySelector('select').value});
    $('#add').onclick=()=>{readQ();qs.push({id:uid(),q:'',options:['','','','']});draw()};
    app.querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>{if(confirm('Delete this question?')){readQ();qs.splice(+b.dataset.d,1);draw()}});
    $('#new').onclick=()=>{if(confirm('Start a blank test with a new score list? The current questions will be replaced when you save.')){test.id=uid();qs.length=0;key={};draw()}};
    $('#save').onclick=async()=>{
      readQ();
      if(qs.some(q=>!q.q.trim()||!q.options[key[q.id]]||q.options.filter(Boolean).length<2))return alert('Each question needs text, at least 2 options, and a correct answer that is not blank.');
      try{await setDoc(doc(db,'keys',test.id),{answers:key});await setDoc(doc(db,'tests','current'),test);alert('Saved')}
      catch(e){alert('Not saved: '+e.message)}
    };
    $('#view').onclick=details;
    $('#out').onclick=()=>signOut(auth).then(details);
    $('#scores').onclick=()=>{readQ();scores(key)};
  };
  draw();
}
async function scores(key){
  let snap;
  try{snap=await getDocs(collection(db,'subs',test.id,'list'))}catch(e){return alert('Could not load scores: '+e.message)}
  const rows=snap.docs.map(d=>{const s=d.data();return{id:d.id,name:s.name,score:test.questions.filter(q=>s.answers?.[q.id]===key[q.id]).length+' / '+test.questions.length}})
    .sort((a,b)=>parseInt(b.score)-parseInt(a.score));
  app.innerHTML=`<h2>Scores (${rows.length})</h2><table><tr><th>Name</th><th>Score</th><th></th></tr>
  ${rows.map(r=>`<tr><td>${esc(r.name)}</td><td>${r.score}</td><td><button class="del" data-id="${esc(r.id)}">Remove</button></td></tr>`).join('')}</table>
  <div class="row"><button id="pdf">Download PDF</button><button class="alt" id="re">Refresh</button><button class="alt" id="bk">Back</button></div>`;
  $('#pdf').onclick=()=>{const p=new window.jspdf.jsPDF();p.text(test.title+(test.subject?' - '+test.subject:''),14,16);
    p.autoTable({startY:22,head:[['Name','Score']],body:rows.map(r=>[r.name,r.score])});p.save('scores.pdf')};
  app.querySelectorAll('[data-id]').forEach(b=>b.onclick=async()=>{if(confirm('Remove this entry?')){await deleteDoc(doc(db,'subs',test.id,'list',b.dataset.id));scores(key)}});
  $('#re').onclick=()=>scores(key);$('#bk').onclick=admin;
}

getTest().then(t=>{test=t;details()},()=>app.textContent='Could not connect. Check your internet and reload.');
