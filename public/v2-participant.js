const $=s=>document.querySelector(s);
const labels={I:'Preferred name',T:'Street address',U:'Address line 2',V:'City / town',W:'Province',X:'Postal code',Z:'Email address',AA:'Mobile number (international format)','extra.school':'School','extra.grade_2027':'Grade in 2027','extra.scout_group':'Scout group','extra.scout_district':'Scout district','extra.occupation':'Occupation','extra.employer':'Employer'};
let original={};
const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text??'';return n;};
function say(message,error=false){const n=$('#notice');n.textContent=message;n.className=message?(error?'error':'success'):'';}
async function api(path,data){const r=await fetch('/api/v2/participant/'+path,{method:data?'POST':'GET',credentials:'same-origin',cache:'no-store',...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});const j=await r.json();if(!r.ok)throw Object.assign(Error(j.error||'Request failed'),{status:r.status});return j;}
function signedOut(){original={};$('#travel-groups').replaceChildren();$('#flights').replaceChildren();$('#finance').replaceChildren();$('#documents').replaceChildren();$('#fields').replaceChildren();$('#requests').replaceChildren();$('#statuses').replaceChildren();$('#name').textContent='';$('#reference').textContent='';$('#dashboard').hidden=true;$('#auth').hidden=false;}
function render(p){original=p.profile;$('#auth').hidden=true;$('#dashboard').hidden=false;$('#name').textContent=[p.firstName,p.lastName].filter(Boolean).join(' ');$('#reference').textContent=[p.reference,p.role].filter(Boolean).join(' · ');const status=$('#statuses');status.replaceChildren();for(const [k,v] of [['Selection',p.selection],['Attendance',p.attendance],['Poland registration',p.polandStatus]]){const card=el('div');card.className='cmt-stat';card.append(el('span',k),el('strong',v));status.append(card);}$('#registration-message').textContent=p.polandStatus==='Draft'?'Your Poland registration is incomplete. Contact CMT if you need your secure registration link.':'Current registration status: '+p.polandStatus+'. Contact CMT for corrections to locked registration fields.';const fields=$('#fields');fields.replaceChildren();for(const [key,value] of Object.entries(original)){if(!labels[key])continue;const wrap=el('div');wrap.className='field';const label=el('label',labels[key]);const input=el('input');input.id='profile-'+key;input.dataset.key=key;input.value=value;input.maxLength=300;input.type=key==='Z'?'email':key==='AA'?'tel':'text';label.htmlFor=input.id;wrap.append(label,input);fields.append(wrap);}const requests=$('#requests');requests.replaceChildren();for(const r of p.requests){const line=el('p','#'+r.id+' · '+r.state+' · '+new Date(r.created_at).toLocaleDateString('en-ZA'));requests.append(line);}if(!p.requests.length)requests.textContent='No profile changes submitted.';}
async function load(){try{render(await api('profile'));await loadDocuments();await loadFinance();await loadFlights();await loadTravelGroups();}catch(e){signedOut();if(e.status!==401)throw e;}}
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
   try{const response=await fetch('/api/v2/participant/documents/'+req.id,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/octet-stream'},body:f});const data=await response.json();if(!response.ok)throw Object.assign(Error(data.error||'Upload failed'),{status:response.status});input.value='';await loadDocuments();await loadFinance();say('Document uploaded for verification.');}catch(error){say(error.message,true);if(error.status===401)signedOut();}finally{b.disabled=false;}
  });
  card.append(form);root.append(card);
 }
 if(!data.requirements.length)root.textContent='No document requirements assigned yet.';
}
async function loadFinance(){
 const [f,d]=await Promise.all([api('finance'),api('documents')]);const root=$('#finance');root.replaceChildren();
 const money=c=>new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'}).format(c/100);
 const stats=el('div');stats.className='cmt-stats';for(const [label,value] of [['Charges',f.chargesCents],['Credits',f.creditsCents],['Outstanding balance',Math.max(0,f.balanceCents)],['Credit balance',Math.max(0,-f.balanceCents)]]){const card=el('div');card.className='cmt-stat';card.append(el('span',label),el('strong',money(value)));stats.append(card);}root.append(stats);
 if(!f.entries.length)root.append(el('p','No financial transactions have been posted. This does not confirm that all fees have been paid.'));
 else{const scroll=el('div');scroll.className='table-scroll';const table=el('table');table.className='matrix';const head=table.createTHead().insertRow();for(const h of ['Date','Description','Due date','Amount'])head.append(el('th',h));const body=table.createTBody();for(const e of f.entries){const row=body.insertRow();for(const v of [e.effectiveDate,e.description,e.dueDate||'—',money(e.amountCents)])row.insertCell().textContent=v;}scroll.append(table);root.append(scroll);}
 root.append(el('h3','Payment claims'));for(const c of f.claims)root.append(el('p','#'+c.id+' · '+money(c.amountCents)+' · '+c.state+(c.reason?' · '+c.reason:'')));
 const used=new Set(f.claims.map(c=>c.documentId));const docs=d.requirements.filter(q=>q.kind==='payment_proof').flatMap(q=>q.documents).filter(doc=>['Pending','Verified'].includes(doc.status)&&!used.has(doc.id));
 if(!docs.length){root.append(el('p','Upload a new proof-of-payment document under My documents before submitting a claim. Contact CMT if the requirement has not been assigned.'));return;}
 const form=el('form');form.className='fields';const select=el('select');select.required=true;select.append(new Option('Select uploaded proof',''));for(const doc of docs)select.append(new Option('Document #'+doc.id+' · '+doc.status,String(doc.id)));
 const amount=el('input');amount.required=true;amount.inputMode='decimal';amount.pattern='[0-9]+([.][0-9]{1,2})?';const date=el('input');date.type='date';date.required=true;const ref=el('input');ref.required=true;ref.maxLength=150;
 for(const [label,input] of [['Proof of payment',select],['Payment amount (ZAR)',amount],['Payment date',date],['Payment reference',ref]]){const wrap=el('div');wrap.className='field';const l=el('label',label);l.append(input);wrap.append(l);form.append(wrap);}const b=el('button','Submit payment claim');b.className='primary';form.append(b);form.addEventListener('submit',e=>{e.preventDefault();busy(form,async()=>{await api('finance',{documentId:Number(select.value),amount:amount.value,paymentDate:date.value,reference:ref.value});await loadFinance();say('Payment claim submitted for verification.');});});root.append(form);
}
async function loadFlights(){
 const {trips}=await api('flights');const root=$('#flights');root.replaceChildren();
 for(const direction of ['outbound','return']){
  const card=el('section');card.className='screen';card.append(el('h3',direction==='outbound'?'Outbound to Poland':'Return from Poland'));
  const trip=trips.find(t=>t.direction===direction);
  if(!trip){card.append(el('p','No confirmed flight group assigned yet.'));root.append(card);continue;}
  card.append(el('p',trip.label+' · '+trip.bookingState));
  if(trip.bookingReference)card.append(el('p','Booking reference: '+trip.bookingReference));
  if(trip.firstSchengen)card.append(el('p','First Schengen entry: '+trip.firstSchengen));
  for(const s of trip.segments){const segment=el('div');segment.className='review-row';const info=el('div');info.append(el('strong',s.airline+' '+s.number+' · '+s.from+' → '+s.to),el('p','Departure: '+s.departureDate+' '+s.departureTime+' ('+s.departureZone+')'),el('p','Arrival: '+s.arrivalDate+' '+s.arrivalTime+' ('+s.arrivalZone+')'));segment.append(info);card.append(segment);}
  if(trip.notes)card.append(el('p',trip.notes));root.append(card);
 }
}
async function loadTravelGroups(){
 const {groups}=await api('travel-groups');const root=$('#travel-groups');root.replaceChildren();
 for(const scope of ['general','outbound','return']){
  const card=el('section');card.className='screen';card.append(el('h3',scope==='general'?'General travel group':scope==='outbound'?'Outbound group':'Return group'));
  const g=groups.find(g=>g.scope===scope);
  if(!g){card.append(el('p','No confirmed group assigned yet.'));root.append(card);continue;}
  card.append(el('p',g.label+' · '+g.memberRole));
  if(g.startDate||g.endDate)card.append(el('p',[g.startDate,g.endDate].filter(Boolean).join(' to ')));
  for(const l of g.leaders)card.append(el('p',l.role+': '+l.name));
  if(!g.leaders.length)card.append(el('p','Leadership details not assigned yet.'));
  if(g.meetingPoint)card.append(el('p','Meeting point: '+g.meetingPoint));
  if(g.meetingTime)card.append(el('p','Meeting time: '+g.meetingTime));
  if(g.instructions)card.append(el('p',g.instructions));root.append(card);
 }
}
load().catch(e=>say(e.message,true));