const $=s=>document.querySelector(s);
const labels={I:'Preferred name',T:'Street address',U:'Address line 2',V:'City / town',W:'Province',X:'Postal code',Z:'Email address',AA:'Mobile number (international format)','extra.school':'School','extra.grade_2027':'Grade in 2027','extra.scout_group':'Scout group','extra.scout_district':'Scout district','extra.occupation':'Occupation','extra.employer':'Employer'};
let original={};
const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text??'';return n;};
function say(message,error=false){const n=$('#notice');n.textContent=message;n.className=message?(error?'error':'success'):'';}
async function api(path,data){const r=await fetch('/api/v2/participant/'+path,{method:data?'POST':'GET',credentials:'same-origin',cache:'no-store',...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});const j=await r.json();if(!r.ok)throw Object.assign(Error(j.error||'Request failed'),{status:r.status});return j;}
function signedOut(){original={};$('#documents').replaceChildren();$('#fields').replaceChildren();$('#requests').replaceChildren();$('#statuses').replaceChildren();$('#name').textContent='';$('#reference').textContent='';$('#dashboard').hidden=true;$('#auth').hidden=false;}
function render(p){original=p.profile;$('#auth').hidden=true;$('#dashboard').hidden=false;$('#name').textContent=[p.firstName,p.lastName].filter(Boolean).join(' ');$('#reference').textContent=[p.reference,p.role].filter(Boolean).join(' · ');const status=$('#statuses');status.replaceChildren();for(const [k,v] of [['Selection',p.selection],['Attendance',p.attendance],['Poland registration',p.polandStatus]]){const card=el('div');card.className='cmt-stat';card.append(el('span',k),el('strong',v));status.append(card);}$('#registration-message').textContent=p.polandStatus==='Draft'?'Your Poland registration is incomplete. Contact CMT if you need your secure registration link.':'Current registration status: '+p.polandStatus+'. Contact CMT for corrections to locked registration fields.';const fields=$('#fields');fields.replaceChildren();for(const [key,value] of Object.entries(original)){if(!labels[key])continue;const wrap=el('div');wrap.className='field';const label=el('label',labels[key]);const input=el('input');input.id='profile-'+key;input.dataset.key=key;input.value=value;input.maxLength=300;input.type=key==='Z'?'email':key==='AA'?'tel':'text';label.htmlFor=input.id;wrap.append(label,input);fields.append(wrap);}const requests=$('#requests');requests.replaceChildren();for(const r of p.requests){const line=el('p','#'+r.id+' · '+r.state+' · '+new Date(r.created_at).toLocaleDateString('en-ZA'));requests.append(line);}if(!p.requests.length)requests.textContent='No profile changes submitted.';}
async function load(){try{render(await api('profile'));await loadDocuments();}catch(e){signedOut();if(e.status!==401)throw e;}}
async function busy(form,fn){const b=form.querySelector('button');b.disabled=true;try{await fn();}catch(e){say(e.message,true);if(e.status===401)signedOut();}finally{b.disabled=false;}}
$('#login').addEventListener('submit',e=>{e.preventDefault();busy(e.currentTarget,async()=>{await api('login',{accountId:Number($('#account').value),password:$('#password').value});$('#password').value='';await load();say('Signed in.');});});
$('#activate').addEventListener('submit',e=>{e.preventDefault();busy(e.currentTarget,async()=>{if($('#new-password').value!==$('#repeat-password').value)throw Error('Passwords do not match');const r=await api('activate',{token:$('#invite').value.trim(),password:$('#new-password').value});$('#account').value=String(r.accountId);e.target.reset();$('#activation').open=false;say('Account activated. Your account number is '+r.accountId+'. Save it and sign in.');});});
$('#profile').addEventListener('submit',e=>{e.preventDefault();busy(e.currentTarget,async()=>{const patch={};for(const input of $('#fields').querySelectorAll('input'))if(input.value.trim()!==original[input.dataset.key])patch[input.dataset.key]=input.value.trim();if(!Object.keys(patch).length)throw Error('No changes to submit');const r=await api('profile',{patch});await load();say('Change request #'+r.id+' submitted for CMT review.');});});
$('#logout').addEventListener('click',async()=>{try{await api('logout',{});signedOut();say('Signed out.');}catch(e){say(e.message,true);}});
async function loadDocuments(){
 const data=await api('documents');const root=$('#documents');root.replaceChildren();
 for(const req of data.requirements){
  const card=el('section');card.className='screen';
  card.append(el('h3',req.label),el('p',(req.required?'Required':'Optional')+' · '+req.status));
  for(const doc of req.documents){
   const line=el('p','#'+doc.id+' · '+doc.status+(doc.expiry?' · Expires '+doc.expiry:'')+(doc.reason?' · '+doc.reason:'')+' ');
   const a=el('a','Download');a.href='/api/v2/participant/documents/'+doc.id+'/download';line.append(a);card.append(line);
  }
  const form=el('form'),wrap=el('div');wrap.className='field';
  const label=el('label','Select '+req.label),input=el('input');input.type='file';input.accept='.pdf,.jpg,.jpeg,.png';input.required=true;label.append(input);wrap.append(label);form.append(wrap);
  const b=el('button','Upload document');b.className='primary';form.append(b);
  form.addEventListener('submit',async e=>{
   e.preventDefault();const f=input.files[0];if(!f||f.size>5*1024*1024)return say('Choose a file no larger than 5 MiB.',true);
   b.disabled=true;
   try{const response=await fetch('/api/v2/participant/documents/'+req.id,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/octet-stream'},body:f});const data=await response.json();if(!response.ok)throw Object.assign(Error(data.error||'Upload failed'),{status:response.status});input.value='';await loadDocuments();say('Document uploaded for verification.');}catch(error){say(error.message,true);if(error.status===401)signedOut();}finally{b.disabled=false;}
  });
  card.append(form);root.append(card);
 }
 if(!data.requirements.length)root.textContent='No document requirements assigned yet.';
}
load().catch(e=>say(e.message,true));