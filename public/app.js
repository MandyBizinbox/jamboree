const $=(x)=>document.querySelector(x),app=$('#app'),notice=$('#notice');
let schema,reference='',resumeCode='',values={},step=0, busy=false;
let turnstileWidgetId=null;
const formPreview=new URLSearchParams(location.search).get('preview')==='1';
const emailedResume=new URLSearchParams(location.hash.startsWith('#')?location.hash.slice(1):'').get('resume');
// The private resume link contains bearer credentials. Strip them before
// loading the Turnstile widget or sending any network requests.
if(emailedResume)history.replaceState(null,'',location.pathname+location.search);
function resetChallenge(){
 if(formPreview||!window.turnstile||turnstileWidgetId===null)return;
 try{window.turnstile.reset(turnstileWidgetId)}catch{turnstileWidgetId=null;}
}
function mountChallenge(){
 if(formPreview||!schema?.turnstileSiteKey)return;
 const node=document.querySelector('#turnstile-box');
 if(!node)return;
 const draw=()=>{
  const current=document.querySelector('#turnstile-box');
  if(!window.turnstile||!current||current.dataset.widgetMounted==='true')return;
  try{
   turnstileWidgetId=window.turnstile.render(current,{
    sitekey:schema.turnstileSiteKey,
    action:'registration',
    'expired-callback':()=>{msg('Security check expired. Please complete it again.',true);resetChallenge();},
    'error-callback':()=>{msg('Security check could not load. Refresh the page and try again.',true);}
   });
   current.dataset.widgetMounted='true';
  }catch(e){msg('Could not display Cloudflare security verification. Refresh and try again.',true);}
 };
 if(window.turnstile){draw();return;}
 let script=document.querySelector('script[data-turnstile]');
 if(!script){
  script=document.createElement('script');
  script.dataset.turnstile='1';
  script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.async=true;
  script.onerror=()=>msg('Could not load Cloudflare security verification. Check your connection.',true);
  document.head.appendChild(script);
 }
 script.addEventListener('load',draw,{once:true});
}
function challengeToken(){
 if(formPreview)return '';
 if(!schema?.turnstileSiteKey)throw Error('Cloudflare verification is not configured. Contact CMT.');
 const token=window.turnstile&&turnstileWidgetId!==null?window.turnstile.getResponse(turnstileWidgetId):'';
 if(!token)throw Error('Complete the Cloudflare security verification before continuing.');
 return token;
}
function challengeMarkup(){
 return formPreview?'':schema?.turnstileSiteKey?'<div class="field"><label>Security verification</label><div id="turnstile-box"></div></div>':'';
}
const esc=x=>String(x??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const labels={F:'First Name',G:'Surname',H:'Surname at Birth / Previous Surname',I:'Preferred Name',J:"Mother's First Name",K:"Father's First Name",L:"Mother's Birth Surname (Maiden Name)",M:'Date of Birth',N:'City or Town of Birth',O:'Country of Birth',P:'Gender',Q:'Religion',R:'Nationality',S:'Identification Number',T:'Street Address',U:'Address Line 2',V:'City / Town',W:'Province',X:'Postal Code',Y:'Country of Residence',Z:'Email Address',AA:'Mobile Phone Number',AF:'Native Language',BD:'Which World Scout Jamboree(s) have you attended?',BW:'Travel Document Type',BY:'Passport / Travel Document Number',CF:'Country of Birth',CT:'Country',CX:'Current country of residence',GM:'Do loud noises, bright lights or crowds cause you difficulty?',FT:'Do religious or personal beliefs affect your healthcare decisions?'};
const phoneColumns=new Set(['AA','BO','DV']),emailColumns=new Set(['Z','BN','DU']);
const dialDirectory=`South Africa:+27|United Kingdom:+44|United States/Canada:+1|Australia:+61|New Zealand:+64|Poland:+48|Germany:+49|France:+33|Netherlands:+31|Belgium:+32|Switzerland:+41|Austria:+43|Italy:+39|Spain:+34|Portugal:+351|Ireland:+353|Denmark:+45|Sweden:+46|Norway:+47|Finland:+358|Iceland:+354|Czechia:+420|Slovakia:+421|Hungary:+36|Romania:+40|Bulgaria:+359|Croatia:+385|Slovenia:+386|Greece:+30|Cyprus:+357|Malta:+356|Lithuania:+370|Latvia:+371|Estonia:+372|Luxembourg:+352|Serbia:+381|Montenegro:+382|North Macedonia:+389|Albania:+355|Bosnia and Herzegovina:+387|Kosovo:+383|Ukraine:+380|Moldova:+373|Türkiye:+90|Georgia:+995|Armenia:+374|Azerbaijan:+994|Israel:+972|UAE:+971|Saudi Arabia:+966|Qatar:+974|Bahrain:+973|Kuwait:+965|Oman:+968|Jordan:+962|Lebanon:+961|Egypt:+20|Morocco:+212|Tunisia:+216|Algeria:+213|Libya:+218|Sudan:+249|South Sudan:+211|Ethiopia:+251|Eritrea:+291|Djibouti:+253|Somalia:+252|Kenya:+254|Uganda:+256|Tanzania:+255|Rwanda:+250|Burundi:+257|DR Congo:+243|Congo:+242|Angola:+244|Zambia:+260|Zimbabwe:+263|Botswana:+267|Namibia:+264|Lesotho:+266|Eswatini:+268|Mozambique:+258|Malawi:+265|Madagascar:+261|Mauritius:+230|Seychelles:+248|Nigeria:+234|Ghana:+233|Cameroon:+237|Senegal:+221|Côte d’Ivoire:+225|Gambia:+220|Sierra Leone:+232|Liberia:+231|Guinea:+224|Guinea-Bissau:+245|Mali:+223|Niger:+227|Chad:+235|Burkina Faso:+226|Togo:+228|Benin:+229|Gabon:+241|Central African Republic:+236|Equatorial Guinea:+240|Cape Verde:+238|Mauritania:+222|China:+86|Hong Kong:+852|Macau:+853|Taiwan:+886|Japan:+81|South Korea:+82|India:+91|Pakistan:+92|Bangladesh:+880|Sri Lanka:+94|Nepal:+977|Bhutan:+975|Maldives:+960|Afghanistan:+93|Iran:+98|Iraq:+964|Kazakhstan:+7|Uzbekistan:+998|Kyrgyzstan:+996|Tajikistan:+992|Turkmenistan:+993|Mongolia:+976|Thailand:+66|Vietnam:+84|Malaysia:+60|Singapore:+65|Indonesia:+62|Philippines:+63|Cambodia:+855|Laos:+856|Myanmar:+95|Brunei:+673|Timor-Leste:+670|Fiji:+679|Papua New Guinea:+675|Samoa:+685|Tonga:+676|Vanuatu:+678|Solomon Islands:+677|Brazil:+55|Argentina:+54|Chile:+56|Colombia:+57|Peru:+51|Ecuador:+593|Bolivia:+591|Paraguay:+595|Uruguay:+598|Venezuela:+58|Guyana:+592|Suriname:+597|Mexico:+52|Guatemala:+502|Belize:+501|El Salvador:+503|Honduras:+504|Nicaragua:+505|Costa Rica:+506|Panama:+507|Cuba:+53|Haiti:+509|Dominican Republic:+1|Jamaica:+1|Trinidad and Tobago:+1|Barbados:+1|Bahamas:+1`.split('|').map(item=>{const pos=item.lastIndexOf(':');return {name:item.slice(0,pos),dial:item.slice(pos+1)};});
function phoneUI(c,value){
 const num=String(value||'').replace(/[\s().-]/g,'');
 const dial=[...dialDirectory].sort((a,b)=>b.dial.length-a.dial.length).find(x=>num.startsWith(x.dial))?.dial||'+27';
 const dialChoices=dialDirectory.filter((item,index,all)=>all.findIndex(other=>other.dial===item.dial)===index);
 const local=num.startsWith(dial)?num.slice(dial.length):num.replace(/^\+27/,'');
 return `<div class="phone-combo" style="display:flex;gap:.5rem;flex-wrap:wrap"><select aria-label="Country dial prefix" data-prefix="${c}" style="flex:1;min-width:12rem">${dialChoices.map(x=>`<option value="${esc(x.dial)}" ${x.dial===dial?'selected':''}>${esc(x.name)} (${esc(x.dial)})</option>`).join('')}</select><input aria-label="Contact number" data-local="${c}" inputmode="tel" autocomplete="tel-national" value="${esc(local)}" style="flex:2;min-width:12rem" placeholder="Contact number"></div>`;
}
function confirmationUI(c){
 const key='form_only.confirm_email_'+c;
 return `<div class="field"><label for="confirm-${c}">Confirm Email Address <span class="req">Required</span></label><input type="email" id="confirm-${c}" data-col="${key}" autocomplete="off" spellcheck="false" value="${esc(values[key]||'')}"></div>`;
}
const guardian=['BI','BJ','BK','BL','BM','BN','BO','BP','BQ','BR','BS','BT','BU','BV'];
const emergency=['DP','DQ','DR','DS','DT','DU','DV','DW','DX','DY','DZ','EA','EB'];
const guardianNames=['First Name','Surname','Relationship','Other Relationship','Nationality','Email Address','Phone Number','Preferred Language','Street Address','Address Line 2','City / Town','Province','Postal Code','Country'];
const emergencyNames=['First Name','Surname','Relationship','Other Relationship','Nationality','Email Address','Phone Number','Street Address','Address Line 2','City / Town','Province','Postal Code','Country'];
guardian.forEach((c,i)=>labels[c]=guardianNames[i]);emergency.forEach((c,i)=>labels[c]=emergencyNames[i]);
const allergenCodes='EH EI EJ EK EL EM EN EO EP EQ ER ES ET EU EV EW EX EY EZ FA FB FC FD FE FF FG FH FI FJ FK FL FM FN FO'.split(' ');
const yesNo=['Yes','No'], otherLanguages=[['French','AK AL AM AN'],['Spanish','AO AP AQ AR'],['Arabic','AS AT AU AV']];
const headingNames={'02':'Participant Details','03':"Participant's Contact & Residential Address",'05':'Participant Languages','06':'Participant Activities & Uniform','07':'Parent / Legal Guardian Details','08':'Participant Travel Documents & Visa Requirements','09':'Participant Visa Details','11':'Emergency Contact Details','12':'Participant Diet & Allergies','13':'Participant Health & Medication','14':'Participant Accessibility & Support'};
const participantSectionInstructions={
 '02':'Enter the details of the person attending the Jamboree. If you are registering your child, enter your child’s information, not your own. Only the specifically labelled mother and father fields require parent information.',
 '03':'Enter the participant’s residential address and contact details. If a child does not have their own email or phone, use the parent or guardian’s contact details for that child.',
 '05':'Answer about the participant’s language abilities, not those of the person completing the form.',
 '06':'Answer about the participant’s comfort levels, previous Jamboree experience and uniform size.',
 '07':'Enter the parent or legal guardian’s own details here, not the participant’s details. This section is specifically for the responsible adult.',
 '08':'Enter the participant’s passports, citizenship and visa information, not the parent’s. Use the Poland entry passport for the main travel document fields; provide a separate South Africa border passport if different. Only the explicitly labelled citizenship holder fields concern a family member.',
 '09':'Enter the participant’s visa and personal information. The EU/EEA/Swiss citizenship holder’s details are the only exception: if applicable, the fields below that question relate to that family member.',
 '11':'Enter the details of the person CMT should contact in an emergency involving the participant. Do not enter the participant’s own details.',
 '12':'Enter the participant’s dietary requirements and allergies, not those of the parent or person completing the form.',
 '13':'Enter the participant’s medical conditions, medication, vaccination history and medical equipment needs.',
 '14':'Enter the participant’s mobility, disability and accessibility needs.'
};
const citizenshipHolderLabels={CN:'EU/EEA/Swiss citizen’s employer or educational institution name',CO:'Citizenship holder’s employer / educational institution address 1',CP:'Citizenship holder’s employer / educational institution address 2 (optional)',CQ:'Citizenship holder’s employer / educational institution city',CR:'Citizenship holder’s employer / educational institution postcode',CS:'Citizenship holder’s employer / educational institution province / state',CT:'Citizenship holder’s employer / educational institution country',CU:'Participant’s relationship to the citizenship holder',CV:'Specify the participant’s relationship to the citizenship holder'};
function participantQuestion(label){return String(label).replace(/\bDo you\b/g,'Does the participant').replace(/\bdo you\b/g,'does the participant').replace(/\bAre you\b/g,'Is the participant').replace(/\bare you\b/g,'is the participant').replace(/\bHave you\b/g,'Has the participant').replace(/\bhave you\b/g,'has the participant').replace(/\bWere you\b/g,'Was the participant').replace(/\bwas your\b/gi,'was the participant’s').replace(/\bWhat is your\b/gi,'What is the participant’s').replace(/\bWhat type of travel document will you use\b/gi,'What type of travel document will the participant use').replace(/\bWhen was your\b/gi,'When was the participant’s').replace(/\byour\b/gi,'the participant’s');}
function registrationFieldLabel(c,label){
 if(citizenshipHolderLabels[c])return citizenshipHolderLabels[c];
 if(['J','K','L'].includes(c))return 'Participant’s '+label;
 if(['BI','BJ','BK','BL','BM','BN','BO','BP','BQ','BR','BS','BT','BU','BV','DP','DQ','DR','DS','DT','DU','DV','DW','DX','DY','DZ','EA','EB'].includes(c))return label;
 if(['F','G','H','I','M','N','O','P','Q','R','S','T','U','V','W','X','Y','Z','AA','AF','BW','BX','BY','BZ','CA','CB','CE','CF','CG','CH','CI','CJ','CK','CX'].includes(c))return 'Participant’s '+label;
 return participantQuestion(label).replace(/Does the participant feels/g,'Does the participant feel');
}
const sectionIndex=()=>schema.sections[step].section.slice(0,2);
const msg=(text,bad=false)=>{notice.innerHTML=`<div class="${bad?'error':'success'}" role="status">${esc(text).replace(/\n/g,'<br>')}</div>`;if(bad)window.scrollTo({top:0,behavior:'smooth'})};
const clearMsg=()=>notice.innerHTML='';
async function api(url,data){const r=await fetch(url,{method:data?'POST':'GET',headers:{'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined,credentials:'same-origin'});let j;try{j=await r.json();}catch{j={error:r.status===429?'The registration service is busy. Please retry shortly.':r.status===503?'The registration service is temporarily unavailable. Please contact CMT.':'The server returned an unexpected response. Please retry.'};}if(!r.ok){const e=new Error((j.errors||[j.error||'Request failed']).join('\n'));e.details=j.errors||[];throw e;}return j;}
const publicRoleName=role=>role==='Adult Patrol Leaders'?'Troop Scouter / Assistant Troop Scouters':role;
function roleOptions(items,value=''){return `<option value="">Select one</option>${(items||[]).map(item=>`<option value="${esc(item)}" ${item===value?'selected':''}>${esc(publicRoleName(item))}</option>`).join('')}`;}
function opts(items,value=''){return `<option value="">Select one</option>${(items||[]).map(x=>`<option value="${esc(x)}" ${value===x?'selected':''}>${esc(x)}</option>`).join('')}`}
function ageMinor(){if(values.A==='Youth Participants')return true;if(!/^\d{4}-\d{2}-\d{2}$/.test(values.M||''))return false;const r=new Date(`${schema.minorReferenceDate||new Date().toISOString().slice(0,10)}T12:00:00Z`),d=new Date(`${values.M}T12:00:00Z`);let a=r.getUTCFullYear()-d.getUTCFullYear();if(r.getUTCMonth()<d.getUTCMonth()||(r.getUTCMonth()===d.getUTCMonth()&&r.getUTCDate()<d.getUTCDate()))a--;return a<18;}
function isVisible(c){const v=values;
 if(v['form_only.travel_v2']==='Yes'&&['CE','CF','CI','CJ','CK','CL','CM','CN','CO','CP','CQ','CR','CS','CT','CU','CV','CW','CX','CZ','DA'].includes(c)&&(!v.CC||v.CC==='No, I do not need a visa'))return false;
 if(v['form_only.passport_pending']===true&&['BW','BX','BY','BZ','CA','CB'].includes(c))return false;
 if(['CD','DB','DC','DI','DO','EC','AB','AC','AD','AE','BH','CY'].includes(c))return false;
 if(['BF','BG'].includes(c))return v.A==='International Service Team';
 if(guardian.includes(c))return ageMinor() && !(c==='BL'&&v.BK!=='Other') && !(['BQ','BR','BS','BT','BU','BV'].includes(c)&&v['form_only.guardian_address_reuse']==='Yes');
 if(emergency.includes(c)){
  if(ageMinor()&&v['form_only.emergency_reuse']==='Yes')return false;
  if(['DW','DX','DY','DZ','EA','EB'].includes(c)&&v['form_only.emergency_address_reuse']==='Yes')return false;
  if(c==='DS')return v.DR==='Other';
 }
 if(c==='BD')return v['form_only.previous_jamboree']==='Yes';
 if(c==='BX')return String(v.BW||'').toLowerCase().includes('other');
 if(c==='CG')return (v['form_only.travel_v2']!=='Yes'||isVisible('CL'))&&v['form_only.nationality_changed']==='Yes';
 if(['CN','CO','CP','CQ','CR','CS','CT'].includes(c))return v.CM==='Yes';
 if(c==='CH')return v['form_only.additional_nationalities']==='Yes';
 if(c==='CK')return String(v.CJ||'').startsWith('Other');if(c==='CU')return v.CM==='Yes';if(c==='CV')return v.CM==='Yes'&&v.CU==='Other';if(c==='CX')return v.CW==='Yes';if(c==='DA')return v.CZ==='Yes';
 if(c==='EE')return v.ED==='Yes';if(c==='EF')return v.ED==='Yes'&&v.EE==='Other';
 const i=allergenCodes.indexOf(c);if(i>=0)return v.EG==='Yes'&&(i%2===0||v[allergenCodes[i-1]]==='Yes');
 if(c==='FQ')return v.FP==='Yes';if(['FR','FS'].includes(c))return v['form_only.regular_medication']==='Yes';if(c==='FV')return v.FU==='Yes';if(c==='FX')return v.FW==='Yes';if(c==='GA')return v.FZ==='Yes';
 if(['GB','GC','GE','GF'].includes(c))return v['form_only.mobility_needs_screen']==='Yes';
 if(c==='GH')return v['form_only.mobility_needs_screen']==='Yes'&&['GB','GC','GE','GF'].some(k=>v[k]==='Yes');
 if(c==='GD')return v['form_only.mobility_needs_screen']==='Yes'&&v.GC==='Yes';if(c==='GG')return v['form_only.mobility_needs_screen']==='Yes'&&v.GF==='Yes';
 if(['GI','GJ','GK','GL','GM','GN'].includes(c))return v['form_only.disability_screen']==='Yes';
 if(c==='GO')return (v['form_only.mobility_needs_screen']==='Yes'||v['form_only.disability_screen']==='Yes')&&['GC','GE','GF','GH','GI','GJ','GK','GL','GM','GN'].some(k=>v[k]==='Yes');
 for(const [name,fields] of otherLanguages)if(fields.split(' ').includes(c))return v[`form_only.language_${name.toLowerCase()}`]==='Yes';
 return true;
}
function isRequired(q){const c=q.column;if(!isVisible(c))return false;
 if(['BL','DS','BX','CK','CV','CX','EF','FQ','FR','GA','GD','GG','BD','CG','CH','GO'].includes(c))return true;
 if(['CO','CQ','CR','CS','CT'].includes(c))return true;
 if(allergenCodes.includes(c))return true;
 if(guardian.includes(c))return c!=='BR';if(emergency.includes(c))return c!=='DX';
 if(['L','EE','FU','FW','GB','GC','GE','GF','GH','GI','GJ','GK','GL','GM','GN'].includes(c))return true;
 return !!q.required||['S','AF','AG','AH','AI','AJ','AW','AX','AY','AZ','BA','BB','BC','BE','BW','BY','BZ','CA','CB','CC','ED','EG','FP','FT','FY','FZ'].includes(c);
}
function field(q,compact=false){const c=q.column;if(!isVisible(c))return '';let list=q.options;
 if(['O','CB','CF'].includes(c))list=countryList();
 if(!list&&['FP','FS','FT','FU','FW','FZ','GB','GC','GE','GF','GH','GI','GJ','GK','GL','GM','GN','CM','CL','CW','CZ','ED','EG'].includes(c))list=['Yes','No',...(['FU','FW'].includes(c)?['Unknown']:[])];
 if(c==='GD')list=['Manual','Electric'];if(c==='FY')list=['Unknown','A+','A-','B+','B-','AB+','AB-','O+','O-'];
 if(allergenCodes.includes(c))list=allergenCodes.indexOf(c)%2===0?yesNo:['Mild','Moderate','Severe','Anaphylaxis'];
 if(c==='BK')list=['Mother','Father','Stepmother','Stepfather','Grandparent','Legal Guardian','Other'];
 if(['AF','BP'].includes(c))list=['Afrikaans','English','isiNdebele','isiXhosa','isiZulu','Sepedi','Sesotho','Setswana','siSwati','Tshivenda','itsonga','South African Sign Language','Other'];
 const label=registrationFieldLabel(c,q.adminLabel||labels[c]||q.label);const val=values[c]??'';const required=isRequired(q);const isDate=['M','BZ','CA','FV','FX'].includes(c);
 let control;if(c==='S')return '';else if(phoneColumns.has(c))control=phoneUI(c,val);else if(list&&list.includes('Yes')&&list.includes('No')&&list.every(opt=>['Yes','No','Unknown'].includes(opt)))control=`<fieldset class="screen"><div class="twochoice">${list.map(opt=>`<label><input data-col="${c}" type="radio" name="answer-${c}" value="${esc(opt)}" ${val===opt?'checked':''}> ${esc(opt)}</label>`).join('')}</div></fieldset>`;else if(list){control=list.length>100?searchChoiceMarkup(c,list,val):`<select data-col="${c}" id="field-${c}">${c==='CC'?opts(list,val).replace('>Visa exists</option>','>I already have a valid Schengen visa</option>'):opts(list,val)}</select>`}
 else if(['FQ','FR','GA','GG','GO','BD','CX','DA'].includes(c))control=`<textarea rows="3" data-col="${c}" id="field-${c}">${esc(val)}</textarea>`;
 else control=`<input data-col="${c}" id="field-${c}" type="${isDate?'date':['Z','BN','DU'].includes(c)?'email':'text'}" value="${esc(val)}" ${['AA','BO','DV'].includes(c)?'inputmode="tel"':''} autocomplete="off">`;
 return `<div class="field ${compact?'compact':''}"><label for="field-${c}">${esc(label)}${required?' <span class="req">Required</span>':''}</label>${control}${c==='H'?'<small>If the participant’s surname has not changed, enter their current surname.</small>':''}${c==='CL'?'<small>Choose I am a student if the participant attends primary school, high school, homeschool, college or university. Do not answer based on the parent’s student status.</small>':''}${c==='CA'?'<small>Check the participant’s passport validity for the intended travel dates. A warning will not block saving.</small>':''}${c==='Z'?'<small><strong>Important:</strong> Check this email address carefully. Official information and instructions from the Polish Jamboree organisers may be sent here.</small>':''}${c==='CM'?'<small>Answer about the participant, not the parent filling in this form. Select Yes if the participant has a family member who holds citizenship of an EU or EEA country or Switzerland. For example, a parent with German, Dutch or Swiss citizenship. Select No if they do not. If you select Yes, the employer or educational institution fields that follow must contain the details of the family member who holds EU/EEA/Swiss citizenship, NOT the participant’s details. Then select how the participant is related to that citizenship holder.</small>':''}</div>${emailColumns.has(c)?confirmationUI(c):''}`;
}
function countryList(){return schema.countries||[];}
function searchChoiceMarkup(c,list,val){const items=[...new Set(list)].sort((x,y)=>x.localeCompare(y));return `<div class="choice-search"><label class="choice-search-label" for="search-${c}">Search options</label><input type="search" id="search-${c}" data-choice-search="${c}" placeholder="Type to filter the list" autocomplete="off" aria-controls="field-${c}"><select data-col="${c}" id="field-${c}">${opts(items,val)}</select><small data-choice-count="${c}">Choose an option from the list.</small></div>`;}
function radio(key,question){return `<fieldset class="screen"><legend>${esc(question)} <span class="req">Required</span></legend><div class="twochoice">${yesNo.map(v=>`<label><input data-col="${key}" type="radio" name="${key}" value="${v}" ${values[key]===v?'checked':''}> ${v}</label>`).join('')}</div></fieldset>`;}
function extraText(key,label,required=false){return `<div class="field"><label for="${key}">${esc(label)}${required?' <span class="req">Required</span>':''}</label><textarea id="${key}" data-col="${key}" rows="3">${esc(values[key]||'')}</textarea></div>`;}
function parentSurnameFields(){return `<div class="fields">${['form_only.mother_current_surname','form_only.father_surname'].map((key,i)=>`<div class="field"><label for="${key}">${i===0?"Mother's Current Surname":"Father's Surname"} <span class="req">Required</span></label><input type="text" id="${key}" data-col="${key}" value="${esc(values[key]||'')}" autocomplete="off" required></div>`).join('')}</div>`;}
function fieldSet(qs,exclude=[]){return `<div class="fields">${qs.filter(q=>!exclude.includes(q.column)).map(q=>field(q,false)).join('')}</div>`;}
function visaGuidance(){
 const country=values.CB||'',ordinary=values.BW==='Ordinary passport';
 const required=['South Africa','Zimbabwe','Namibia','Botswana','Mozambique','Lesotho','Eswatini','Zambia','Malawi','Angola','India','Pakistan','China','Kenya','Nigeria'];
 const eu=['Austria','Belgium','Bulgaria','Croatia','Cyprus','Czech Republic','Czechia','Denmark','Estonia','Finland','France','Germany','Greece','Hungary','Ireland','Italy','Latvia','Lithuania','Luxembourg','Malta','Netherlands','Poland','Portugal','Romania','Slovakia','Slovenia','Spain','Sweden','Iceland','Liechtenstein','Norway','Switzerland'];
 const exempt=['United Kingdom','United States','United States of America','Canada','Australia','New Zealand','Japan','South Korea','Singapore','Israel','Brazil','Argentina','United Arab Emirates'];
 const advice=!ordinary?'CMT review recommended for pending or special travel documents.':required.includes(country)?'A visa is generally required for this passport.':eu.includes(country)?'A Schengen visa is generally not required for this citizenship.':exempt.includes(country)?'Generally visa exempt for a qualifying short stay; check ETIAS.':'Check the official country list or request CMT assistance.';
 return `<div class="visa-guidance"><details><summary>Who requires a Schengen visa?</summary><p>Ordinary passport examples: ${required.join(', ')}. Exceptions may apply.</p></details><details><summary>Who does not require a Schengen visa?</summary><p>EU, EEA and Swiss citizens; qualifying short stays on ordinary passports from countries including ${exempt.join(', ')}. British citizenship and passport category matter.</p></details><details><summary>Multiple citizenships</summary><p>Use the passport intended for entry into Poland or the first Schengen country, not necessarily the passport used at South African border control.</p></details><details><summary>What is ETIAS?</summary><p>Eligible visa-exempt non-EU travellers may need separate travel authorisation by the time of the Jamboree. Check official implementation dates and exceptions.</p><a href="https://travel-europe.europa.eu/etias/about-etias" target="_blank" rel="noopener noreferrer">Official ETIAS guidance</a></details><details><summary>Special circumstances and official country lists</summary><p>Residence permits, family-member rights, special passports and other exceptions require individual review. The examples above are not exhaustive.</p><a href="https://eur-lex.europa.eu/eli/reg/2018/1806/2025-02-03/eng" target="_blank" rel="noopener noreferrer">Official visa-required and visa-exempt country lists</a></details><p class="help"><strong>Guidance only:</strong> ${esc(advice)} Confirm your own answer below.</p></div>`;
}
function visaTracking(qs){
 const p='form_only.',date=(k,label)=>`<div class="field"><label for="${p+k}">${esc(label)}</label><input type="date" id="${p+k}" data-col="${p+k}" value="${esc(values[p+k]||'')}"></div>`;
 const required=values.CC==='Yes, I do need a Schengen visa',existing=values.CC==='Visa exists';
 return visaGuidance()+fieldSet(qs.filter(q=>q.column==='CC'))+(required||existing?`<h3>Visa application information</h3>${radio('form_only.nationality_changed','Was the participant’s nationality at birth different from their current nationality?')}${fieldSet(qs.filter(q=>q.column==='CG'))}${required?radio(p+'visa_applied','Has the participant applied for their Schengen visa?')+(values[p+'visa_applied']==='Yes'?date('visa_applied_date','Date applied'):values[p+'visa_applied']==='No'?date('visa_intended_date','Intended application date'):'')+radio(p+'visa_previous','Has the participant previously applied for a Schengen visa?'):''}${values.CL==='I am not a student'?radio(p+'has_employer','Does the participant currently have an employer?'):''}${fieldSet(qs.filter(q=>!['BW','BX','BY','BZ','CA','CB','CC','CG','CH','DA'].includes(q.column)))}${values.CZ==='Yes'?date('fingerprint_date','Date fingerprints were collected')+extraText(p+'visa_sticker_number','Previous visa sticker number (if known)'):''}${values.CL==='I am a student'?extraText(p+'visa_school_name','Participant school / college / university name')+extraText(p+'visa_school_address','Participant educational institution address'):''}</h3>`:values.CC==='No, I do not need a visa'?`<div class="field"><label for="etias-status">ETIAS travel authorisation status (if applicable)</label><select id="etias-status" data-col="${p}etias_status">${opts(['Not applicable','To be checked','Not yet applied','Applied','Authorisation received'],values[p+'etias_status']||'')}</select></div>`:'');
}

function renderInputs(section){const sectionNo=section.section.slice(0,2), qs=section.questions;
 if(sectionNo==='05'){
  let html=fieldSet(qs,['AG','AH','AI','AJ',...otherLanguages.flatMap(([name,cols])=>cols.split(' '))]);
  if(values.AF==='Other')html+=extraText('form_only.native_language_other','Please specify your native language',true);
  html+=`<div class="row">${otherLanguages.map(([name])=>radio(`form_only.language_${name.toLowerCase()}`,`Does the participant know ${name}?`)).join('')}</div>`;
  html+=`<h3>English proficiency <span class="req">Required for everyone</span></h3><p class="note">Please rate the participant’s English reading, writing, speaking and listening skills, even if their native language is Afrikaans or another language. Selecting a native language does not replace this English assessment.</p><div class="table-scroll"><table class="matrix"><thead><tr><th>Language</th><th>Reading</th><th>Writing</th><th>Speaking</th><th>Listening</th></tr></thead><tbody><tr><th scope="row">English <span class="req">Required</span></th>${qs.filter(q=>['AG','AH','AI','AJ'].includes(q.column)).map(q=>`<td>${field(q,true)}</td>`).join('')}</tr>`;
  for(const [name,cols] of otherLanguages)if(values[`form_only.language_${name.toLowerCase()}`]==='Yes')html+=`<tr><th>${name}</th>${qs.filter(q=>cols.split(' ').includes(q.column)).map(q=>`<td>${field(q,true)}</td>`).join('')}</tr>`;
  return html+'</tbody></table></div>';
 }
 if(sectionNo==='06'){
  const comfort=['AW','AX','AY','AZ','BA','BB','BC'];let html='<h3>Activity comfort</h3><p class="note">Each question concerns comfort, not swimming ability or fitness.</p><div class="table-scroll"><table class="matrix"><thead><tr><th>Activity or environment</th><th>Comfort level</th></tr></thead><tbody>';
  html+=qs.filter(q=>comfort.includes(q.column)).map(q=>{
   const choices=(q.options||[]).map(o=>typeof o==='string'?o:o.label);
   if(choices.length!==2)throw Error('Activity comfort mapping unavailable for '+q.column);
   const affirmative=choices.find(v=>/feel comfortable/i.test(v)&&!/not/i.test(v));
   const negative=choices.find(v=>/not feel comfortable/i.test(v));
   if(!affirmative||!negative)throw Error('Activity comfort options must be mapped for '+q.column);
   return `<tr><th scope="row" id="activity-label-${q.column}">${esc(participantQuestion(q.label))}</th><td><fieldset class="screen" aria-labelledby="activity-label-${q.column}"><div class="twochoice"><label><input type="radio" name="activity-${q.column}" data-col="${q.column}" value="${esc(affirmative)}" ${values[q.column]===affirmative?'checked':''}> Comfortable</label><label><input type="radio" name="activity-${q.column}" data-col="${q.column}" value="${esc(negative)}" ${values[q.column]===negative?'checked':''}> Not Comfortable</label></div></fieldset></td></tr>`;
  }).join('')+'</tbody></table></div>';
  html+=radio('form_only.previous_jamboree','Has the participant attended a previous World Scout Jamboree?');
  return html+fieldSet(qs,comfort);
 }
 if(sectionNo==='07'){let html='';if(ageMinor())html+=radio('form_only.guardian_address_reuse',"Does the parent or guardian live at the participant's address?");html+=fieldSet(qs);if(ageMinor())html+=`<label class="consent"><input type="checkbox" data-col="form_only.guardian_authority" ${values['form_only.guardian_authority']?'checked':''}> I confirm that I am authorised to provide this guardian information and consent, or that the named legal guardian has provided the necessary authority.</label>`;if(values.BP==='Other')html+=extraText('form_only.guardian_language_other','Please specify the guardian’s preferred language',true);return html;}
 if(sectionNo==='08'){
 values['form_only.travel_v2']='Yes';delete values['form_only.visa_unsure'];
 const p='form_only.sa_passport_',multiple=values['form_only.additional_nationalities'],same=values['form_only.same_travel_passport'],pendingSA=values[p+'pending']===true;
 const extra=(key,label,type='text')=>`<div class="field"><label for="field-${p+key}">${esc(label)}</label><input id="field-${p+key}" data-col="${p+key}" type="${type}" value="${esc(values[p+key]||'')}"></div>`;
 const citizenship=`<h3>A. Citizenship</h3>${radio('form_only.additional_nationalities','Does the participant hold citizenship of more than one country (dual or multiple citizenship)?')}`;
 if(!['Yes','No'].includes(multiple))return citizenship;
 const nationality=`<div class="field"><label for="field-R">Participant's primary nationality</label>${searchChoiceMarkup('R',schema.sections.flatMap(s=>s.questions).find(q=>q.column==='R')?.options||countryList(),values.R||'')}</div>`;
 const citizenshipDetails=nationality+(multiple==='Yes'?fieldSet(qs.filter(q=>q.column==='CH')):'');
 const sameQuestion=multiple==='Yes'?radio('form_only.same_travel_passport','Will the participant use the same passport for South African border control and entry into Poland / Schengen?'):'';
 const sa=multiple==='Yes'&&same==='No'?`<h3>B. South African border control passport</h3><p class="note">Passport used to leave and re-enter South Africa.</p><div class="field"><label for="field-${p}country">Issuing country</label>${searchChoiceMarkup(p+'country',countryList(),values[p+'country']||'')}</div><label class="consent"><input type="checkbox" data-col="${p}pending" ${pendingSA?'checked':''}> This passport has not yet been issued</label>`+(pendingSA?'<p class="help">South Africa border passport pending.</p>':extra('number','Passport number')+extra('issue','Issue date','date')+extra('expiry','Expiry date','date')):'';
 if(multiple==='Yes'&&!['Yes','No'].includes(same))return citizenship+citizenshipDetails+sameQuestion;
 const passportHeading=multiple==='Yes'&&same==='No'?'C. Passport used to enter Poland / Schengen':'B. Participant passport details';
 const passport=`<h3>${passportHeading}</h3><p class="note">${multiple==='Yes'&&same==='No'?'Enter the passport used for entry into Poland / Schengen.':'Enter the passport the participant will use for both borders.'}</p><label class="consent"><input type="checkbox" id="passport-pending" data-col="form_only.passport_pending" ${values['form_only.passport_pending']===true?'checked':''}> This passport has not yet been issued</label>${values['form_only.passport_pending']===true?'<p class="help">Passport pending. CMT will need the actual details once issued.</p>':''}${fieldSet(qs.filter(q=>['BW','BX','BY','BZ','CA','CB'].includes(q.column)))}`;
 return citizenship+citizenshipDetails+sameQuestion+sa+passport+`<h3>${multiple==='Yes'&&same==='No'?'D':'C'}. Visa requirement</h3><p class="note">Answer using the passport intended for entry into Poland / Schengen.</p>${visaTracking(qs)}`;

 }
 if(sectionNo==='11'){
  let html=ageMinor()?radio('form_only.emergency_reuse','Use the parent or legal guardian as the emergency contact?'):'';
  if(ageMinor()&&values['form_only.emergency_reuse']==='Yes')return html+'<div class="help">The parent/guardian information will be copied to the emergency-contact fields for export.</div>';
  html+=radio('form_only.emergency_address_reuse',"Does the emergency contact live at the participant's address?");return html+fieldSet(qs);
 }
 if(sectionNo==='12')return `<div class="help">Start with dietary and allergy screening. Follow-ups appear only for the answers that need them.</div>${fieldSet(qs)}`;
 if(sectionNo==='13')return `${radio('form_only.regular_medication','Does the participant take medication regularly?')}${fieldSet(qs)}${values.FT==='Yes'?extraText('form_only.healthcare_beliefs_explanation','Explain relevant healthcare decisions',true):''}`;
 if(sectionNo==='14')return `${radio('form_only.mobility_needs_screen','Does the participant have mobility restrictions or require mobility assistance?')}${radio('form_only.disability_screen','Does the participant have disability or accessibility needs that may require support?')}${fieldSet(qs)}`;
 if(sectionNo==='02'){
  const middle=qs.filter(q=>['F','G','H','I','J','K','L'].includes(q.column));
  const rest=qs.filter(q=>!['F','G','H','I','J','K','L'].includes(q.column));
  const currentTroop=values['form_only.troop_name']||'';
  const troopOptions=[...new Set([...(schema.troops||[]),...(currentTroop?[currentTroop]:[])])];
  const initialDetails=`<h3>Registration Details</h3><div class="review-row"><span>Registration Role</span><strong>${esc(publicRoleName(values.A))}</strong></div><div class="review-row"><span>Participant National Identification Number</span><strong>${esc(values.S)}</strong></div><div class="review-row"><span>Jamboree Number</span><strong>${esc(values['form_only.jamboree_number']||'CMT assignment pending')}</strong></div><div class="review-row"><span>Person completing registration</span><strong>${esc(values['form_only.completed_by'])}</strong></div>${values.A==='Youth Participants'?`<div class="field"><label for="edit-troop">Troop (Youth Participants) <strong class="required">REQUIRED</strong></label><select id="edit-troop" data-col="form_only.troop_name">${opts(troopOptions,currentTroop)}</select><small>Correct the participant's troop here if necessary.</small></div>`:''}<p class="note">Contact CMT if the registration role, identity number, Jamboree number or person completing registration requires correction.</p>`;
  return initialDetails+fieldSet(middle)+parentSurnameFields()+fieldSet(rest);
 }
 return fieldSet(qs);
}
function attachInputs(){
 document.querySelectorAll('[data-choice-search]').forEach(search=>{
  const c=search.dataset.choiceSearch,select=document.getElementById('field-'+c),note=document.querySelector('[data-choice-count="'+c+'"]');
  const all=[...select.options].filter(o=>o.value).map(o=>o.value);
  const filter=()=>{const term=search.value.trim().toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');const selected=values[c]||'';const matches=all.filter(v=>v.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(term));const shown=selected&&!matches.includes(selected)&&all.includes(selected)?[selected,...matches]:matches;select.innerHTML=opts(shown,selected);note.textContent=matches.length?matches.length+' matching options. Choose from the list below the search box.':'No matching options. Try a different spelling.';if(term&&matches.length>1)select.size=Math.min(7,shown.length+1);else select.size=1;};
  search.addEventListener('input',filter);search.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();select.focus();}});
 });
 document.querySelectorAll('[data-prefix],[data-local]').forEach(el=>{
  const c=el.dataset.prefix||el.dataset.local;
  const sync=()=>{
   const prefix=document.querySelector('[data-prefix="'+c+'"]')?.value||'+27';
   const local=document.querySelector('[data-local="'+c+'"]')?.value||'';
   const digits=local.replace(/\D/g,'').replace(/^0+(?=\d)/,'');
   values[c]=digits?prefix+digits:'';
  };
  el.addEventListener('change',sync);
  if(el.dataset.local)el.addEventListener('input',sync);
 });
 document.querySelectorAll('[data-col]').forEach(el=>{el.addEventListener(['TEXTAREA','INPUT'].includes(el.tagName)&&!['radio','checkbox'].includes(el.type)?'input':'change',()=>{if(el.type==='radio'&&!el.checked)return;const key=el.dataset.col;values[key]=el.type==='checkbox'?el.checked:el.value;if(key==='form_only.additional_nationalities'){if(values[key]==='No')values['form_only.same_travel_passport']='Yes';else delete values['form_only.same_travel_passport'];}if(key==='CM'&&values.CM!=='Yes'){for(const dependent of ['CN','CO','CP','CQ','CR','CS','CT','CU','CV'])delete values[dependent];}if(key==='form_only.passport_pending'){for(const c of ['BW','BX','BY','BZ','CA','CB'])values[c]='';if(el.checked){values.BY='PENDING';values.BZ='1900-01-01';values.CA='1900-01-01';}else{values.CB='South Africa';}}if(el.tagName==='SELECT'||el.type==='radio'||key==='form_only.passport_pending'||key==='form_only.sa_passport_pending'){
  const preserve=document.activeElement?.dataset.col, scroll=window.scrollY;renderSection(false);window.scrollTo({top:scroll,behavior:'instant'});if(preserve&&document.querySelector(`[data-col="${preserve}"]`))document.querySelector(`[data-col="${preserve}"]`).focus({preventScroll:true});
 }});});}
function nav(){return `<nav class="steps" aria-label="Registration sections">${schema.sections.map((s,i)=>`<button type="button" class="${step===i?'active':''}" data-go="${i}" ${step===i?'aria-current="step"':''}>${String(i+1).padStart(2,'0')} · ${esc(headingNames[s.section.slice(0,2)]||s.section)}</button>`).join('')}</nav>`;}
function renderSection(top=true){clearMsg();const s=schema.sections[step],num=sectionIndex();app.innerHTML=`<div class="card">${formPreview?'<p class="help" role="status">INSPECTION MODE: answers stay in this tab only. No server saving, no real submission.</p>':''}<small>PARTICIPANT REGISTRATION · SECTION ${num}</small><h2>${esc(headingNames[num]||s.section)}</h2><p class="intro">${esc(participantSectionInstructions[num]||'Provide details for the participant attending the Jamboree.')} </p><div class="help"><strong>Registration for: ${esc([values.F,values.G].filter(Boolean).join(' '))}</strong></div><p class="note">Questions that do not apply will be hidden automatically.</p>${nav()}${renderInputs(s)}<div class="actions"><button type="button" id="save">${formPreview?'Preview: Not Saved':'Save draft'}</button><div><button id="back" ${step===0?'disabled':''}>Back</button> <button class="primary" id="next">${step===schema.sections.length-1?'Save & Review':'Save & Continue'} →</button></div></div></div>`;
 attachInputs();document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>navigate(Number(b.dataset.go)));
 $('#back').onclick=()=>{if(step>0)navigate(step-1);};$('#save').onclick=()=>save(false);$('#next').onclick=()=>save(true);if(top)window.scrollTo(0,0);
}
async function save(advance,nextStep=null){if(busy)return;busy=true;try{if(formPreview){if(nextStep!==null){step=nextStep;renderSection();return;}if(!advance){msg('Form preview only. Nothing is saved or transmitted.');return;}if(step===schema.sections.length-1){await renderReview();return;}step++;renderSection();return;}const result=await api('/api/drafts/save',{reference,code:resumeCode,values,advance,section:step});values=result.values;if(nextStep!==null){step=nextStep;renderSection();return;}if(!advance){msg('Draft saved successfully.');return;}if(step===schema.sections.length-1){await renderReview();return;}step++;renderSection();}catch(e){msg(e.message,true);}finally{busy=false;}}
async function navigate(i){if(!Number.isInteger(i)||i<0||i>=schema.sections.length)return;if(i===step){renderSection();return;}await save(false,i);}
function startPage(){reference='';resumeCode='';values={};step=0;clearMsg();app.innerHTML=`<div class="card"><h2>Register for the 26th World Scout Jamboree</h2><p class="intro">Register without logging in. Parents can create separate registrations for each child, using the same browser and email address.</p>${challengeMarkup()}<div class="registration-choices" aria-label="Choose registration action"><section class="registration-choice registration-choice-new" aria-labelledby="new-registration-heading"><div class="registration-choice-head"><span class="registration-choice-kicker">NEW REGISTRATION</span><h3 id="new-registration-heading">Start a New Registration</h3><p>Create a registration for a participant, Troop Scouter or Assistant Troop Scouter, International Service Team member or contingent staff member. Youth registrations must be completed by a parent or legal guardian.</p></div><div class="registration-choice-fields"><label class="consent"><input id="privacy-start" type="checkbox"> I have read the <a href="/privacy" target="_blank" rel="noopener noreferrer">Scouts SA Jamboree registration privacy notice</a> and understand that personal, identity and health information will be collected for registration.</label><div class="field"><label for="role">Registration Role</label><select id="role">${roleOptions(schema.roles)}</select><small id="role-help">Choose the participant's Jamboree role.</small></div><div class="field"><label for="patrol">Troop (Youth Participants)</label><select id="patrol"><option value="">Choose a role first</option></select><small>Select your Scout’s troop. Patrol allocations will be handled separately by CMT.</small></div><div class="field"><label for="completed">Who is completing this registration?</label><select id="completed">${opts(['Self','Parent / Legal Guardian','Authorised Representative'])}</select><small id="completed-help">Youth participants must be registered by their parent or legal guardian.</small></div><div class="field"><label for="first">Participant First Name</label><input id="first" autocomplete="given-name"></div><div class="field"><label for="surname">Participant Surname</label><input id="surname" autocomplete="family-name"></div><div class="field"><label for="jamboree-number">Participant Jamboree Number (if assigned)</label><input id="jamboree-number" maxlength="40" autocomplete="off" placeholder="Assigned Jamboree Number (if available)"><small>Enter the participant’s assigned Jamboree Number. CMT may add it later if it has not yet been issued.</small></div><div class="field"><label for="identity">Participant National Identification Number</label><input id="identity" type="text" maxlength="80" autocomplete="off" required><small>Enter the participant’s own national ID number, including any letters or separators. South African and international identification numbers are accepted. Do not enter the parent’s ID number.</small></div><div class="field"><label for="dob">Participant Date of Birth</label><input id="dob" type="date"></div><button class="primary registration-choice-action" id="create">Start New Registration</button></div></section><div class="registration-choice-divider" aria-hidden="true"><span>OR</span></div><section class="registration-choice registration-choice-resume" aria-labelledby="resume-registration-heading"><div class="registration-choice-head"><span class="registration-choice-kicker">RETURNING REGISTRANT</span><h3 id="resume-registration-heading">Continue Your Registration</h3><p>Open any existing registration using your reference and private recovery code, even if it has already been submitted. Previously submitted or approved forms will reopen for amendments and must be resubmitted.</p></div><div class="registration-choice-fields"><div class="field"><label for="ref">Registration Reference</label><input id="ref"></div><div class="field"><label for="secret">Private Recovery Code</label><input id="secret" autocomplete="off"></div><button class="registration-choice-action registration-choice-action-secondary" id="resume">Continue My Registration</button><p class="note">Use your existing private link. If it expired or was revoked under the old system, ask CMT for a replacement amendment link.</p></div></section></div></div>`;
 if(formPreview){
  const banner=document.createElement('p');banner.className='help';banner.setAttribute('role','status');banner.textContent='FULL FORM INSPECTION: all sections available, no database writes or submissions. Use fictitious participant details only.';app.querySelector('.intro')?.after(banner);
  $('#create').textContent='Inspect Registration Form';
  const resumeChoice=$('#resume').closest('.registration-choice');if(resumeChoice)resumeChoice.style.display='none';
  const divider=app.querySelector('.registration-choice-divider');if(divider)divider.style.display='none';
  $('#first').value='Test';$('#surname').value='Participant';$('#identity').value='TEST-PREVIEW-ONLY';
 }
 mountChallenge();
 if(!schema.registrationPrivacyReady&&!formPreview){const legal=document.createElement('p');legal.className='help';legal.textContent='You may complete and save registration fields now. Final submission will become available when the organisers’ agreement is approved.';$('#create').before(legal);}
 if(!schema.turnstileSiteKey&&!formPreview){$('#create').disabled=true;$('#resume').disabled=true;const warning=document.createElement('p');warning.className='help';warning.textContent='Public registration is awaiting security verification configuration. Please contact CMT.';$('#resume').before(warning);}
 $('#patrol').closest('.field').style.display='none';
 $('#role').onchange=()=>{const name=$('#role').value,items=name==='Youth Participants'?(schema.troops||[]):[];$('#patrol').innerHTML=opts(items);$('#patrol').disabled=name!=='Youth Participants';$('#patrol').closest('.field').style.display=name==='Youth Participants'?'':'none';const descriptions={'Youth Participants':'Youth registration: parent or legal guardian completes this form.','Adult Patrol Leaders':'Troop Scouter, Assistant Troop Scouter, or another adult leading a patrol.','International Service Team':'International Service Team (IST) members.','Contingent Management Team':'Contingent Support Team members.','Head of Contingent':'Head of Contingent (HOC): Gary and Andrew.'};$('#role-help').textContent=descriptions[name]||'Choose the participant\'s Jamboree role.';if(name==='Youth Participants'){$('#completed').value='Parent / Legal Guardian';$('#completed').querySelectorAll('option').forEach(o=>{o.disabled=o.value!=='Parent / Legal Guardian'&&o.value!=='';});}else{$('#completed').querySelectorAll('option').forEach(o=>o.disabled=false);}};
 $('#create').onclick=async()=>{try{const role=$('#role').value,firstName=$('#first').value.trim(),surname=$('#surname').value.trim(),dob=$('#dob').value,identificationNumber=$('#identity').value.trim(),jamboreeNumber=$('#jamboree-number').value.trim(),patrol=$('#patrol').value,completedBy=$('#completed').value;if(!role||!firstName||!surname||!dob||!completedBy||!identificationNumber)throw Error('Complete the role, name, ID or passport number, and date of birth.');if(identificationNumber.length>80||!/^[A-Za-z0-9][A-Za-z0-9 .\/-]*$/.test(identificationNumber))throw Error('Enter a valid participant national identification number.');if(role==='Youth Participants'&&!patrol)throw Error('Select your Scout’s troop. If it is missing, contact CMT.');if(formPreview){
  reference='FORM-PREVIEW';resumeCode='';
  values={A:role,F:firstName,G:surname,M:dob,S:identificationNumber,E:'',B:'',
   C:'South Africa',D:'Scouts South Africa',Y:'South Africa',CB:'South Africa',
   BV:'South Africa',EB:'South Africa',BM:'South African',DT:'South African',AA:'+27',
   'form_only.completed_by':completedBy,'form_only.troop_name':role==='Youth Participants'?patrol:'',
   'form_only.jamboree_number':jamboreeNumber,'form_only.privacy_notice_version':'2026-12-v1'};
  step=0;renderSection();return;
 }
 const j=await api('/api/drafts',{role,firstName,surname,dob,patrol,troop:role==='Youth Participants'?patrol:'',completedBy,identificationNumber,privacyAcknowledged:$('#privacy-start').checked,privacyVersion:'2026-12-v1',jamboreeNumber,turnstileToken:challengeToken()});reference=j.reference;resumeCode=j.code;values=j.values;showRecovery();}catch(e){resetChallenge();msg(e.message,true)}};
 const resumeRegistration=async()=>{try{const ref=$('#ref').value.trim(),code=$('#secret').value.trim();const j=await api('/api/drafts/resume',{reference:ref,code,turnstileToken:challengeToken()});reference=ref;resumeCode=code;values=j.values;step=0;renderSection();}catch(e){resetChallenge();msg(e.message,true)}};$('#resume').onclick=resumeRegistration;
}
function showRecovery(){
 clearMsg();
 app.innerHTML=`<div class="card"><h2>Email your registration link</h2>
 <p class="intro">We'll email you a private link to resume this registration later. The link expires after 30 days. Keep it safe and don't forward it.</p>
 <div class="field"><label for="recovery-email">Your Email Address</label><input id="recovery-email" type="email" autocomplete="email" placeholder="you@example.com"></div>
 <div class="field"><label for="recovery-email-confirm">Confirm Email Address</label><input id="recovery-email-confirm" type="email" autocomplete="off" placeholder="Re-enter your email address"></div>
 <div class="actions"><button class="primary" id="email-recovery">Email My Resume Link</button><button id="begin" disabled>Continue to Registration</button></div>
 <p id="recovery-status" class="note">Send the email first so you can return to your draft.</p>
 <div id="recovery-fallback" hidden></div></div>`;
 $('#email-recovery').onclick=async()=>{
  const button=$('#email-recovery');button.disabled=true;
  try{
   const email=$('#recovery-email').value.trim(),confirmEmail=$('#recovery-email-confirm').value.trim();
   if(!email||email.toLowerCase()!==confirmEmail.toLowerCase())throw Error('Enter the same valid email address twice.');
   const result=await api('/api/drafts/recovery-email',{reference,code:resumeCode,email,confirmEmail});
   if(result.sent){
    $('#recovery-email').disabled=true;$('#recovery-email-confirm').disabled=true;
    button.textContent='Email Sent';$('#begin').disabled=false;
    $('#recovery-status').textContent='Your resume link has been emailed. Check your inbox and spam folder. You can continue now.';
    msg('Amazon SES accepted the email. Check your inbox for the private resume link.');return;
   }
  }catch(e){
   msg(e.message,true);
   // Do not strand applicants when SES is unavailable. Reveal the manual
   // recovery values only when delivery fails, not by default.
   const fallback=$('#recovery-fallback');fallback.hidden=false;
   fallback.innerHTML=`<p class="note">Email could not be sent. Save these details somewhere private before continuing:</p>
    <div class="field"><label>Registration Reference</label><div class="refs">${esc(reference)}</div></div>
    <div class="field"><label>Private Recovery Code</label><div class="refs">${esc(resumeCode)}</div></div>
    <button type="button" id="copy-fallback">Copy Recovery Details</button>`;
   $('#copy-fallback').onclick=async()=>{
    try{await navigator.clipboard.writeText(`WSJ Registration\nReference: ${reference}\nRecovery code: ${resumeCode}`);msg('Recovery details copied. Store them privately.');}
    catch{msg('Copy the displayed reference and code manually.',true);}
   };
   $('#recovery-status').textContent='You can proceed without an email, but you must save the displayed reference and code to resume later.';
   $('#begin').disabled=false;
  }
  button.disabled=false;
 };
 $('#begin').onclick=()=>{step=0;renderSection()};
}
async function renderReview(){
 clearMsg();
 let problems=[];
 if(!formPreview){try{const j=await api('/api/drafts/check',{reference,code:resumeCode,values});problems=j.issues||[];}catch(e){msg(e.message,true);return;}}
 const consentErrors=['Registration consent required','Explicit consent for medical and accessibility information is required','Jamboree data sharing consent is required','Privacy notice acknowledgment version missing','Name of person providing consent is required'];
 const fieldProblems=problems.filter(x=>!consentErrors.some(c=>x.includes(c)));
 const sharingHelp='Registration details needed to organize the Jamboree may be shared with the Polish organizers and authorized WOSM members, as explained in the privacy notice.';
 app.innerHTML=`<div class="card">${formPreview?'<p class="help">FORM PREVIEW: nothing will be submitted or saved. Review the questions and return to any section.</p>':''}<small>FINAL REVIEW</small><h2>Review Your Registration</h2><p class="intro">Confirm the information for the participant before submitting it to CMT.</p>${nav()}
 <div class="review-row"><span>Participant</span><strong>${esc(values.F)} ${esc(values.G)}</strong></div>
 <div class="review-row"><span>Role</span><strong>${esc(publicRoleName(values.A))}</strong></div>
 <div class="review-row"><span>Date of Birth</span><strong>${esc(values.M)}</strong></div>${values['form_only.passport_pending']===true?'<div class="help">Passport pending: the real passport information must be supplied to CMT once available.</div>':''}
 <div class="review-row"><span>Troop</span><strong>${esc(values['form_only.troop_name']||'CMT assignment pending')}</strong></div><div class="review-row"><span>Jamboree Number</span><strong>${esc(values['form_only.jamboree_number']||'CMT assignment pending')}</strong></div>
 ${fieldProblems.length?`<div class="error"><strong>${fieldProblems.length} issue(s) to resolve</strong><ul>${fieldProblems.map(t=>`<li>${esc(t)}</li>`).join('')}</ul></div>`:'<div class="success">Registration answers have passed section validation. Please review the separate consents below.</div>'}
 <h3>Privacy and consent</h3>
 <p><a href="/privacy" target="_blank" rel="noopener noreferrer">Read the Scouts SA registration privacy notice</a>.</p>
 <div class="field"><label for="consent-name">Full name of parent, guardian or adult providing consent</label><input id="consent-name" autocomplete="name" value="${esc(values['form_only.consent_name']||'')}"></div>
 <label class="consent"><input type="checkbox" id="consent" ${values['form_only.consent']?'checked':''}> I have read the registration privacy notice, confirm the information is accurate, and authorize its use for registration and contingent management.</label>
 <label class="consent"><input type="checkbox" id="health-consent" ${values['form_only.health_consent']?'checked':''}> I explicitly agree to the processing and necessary sharing of health, medical, allergy and accessibility details for the participant's safety and Jamboree participation.</label>
 <p class="note">${sharingHelp}</p>
 <label class="consent"><input type="checkbox" id="gdpr-consent" ${values.B==='Yes'?'checked':''}> I have read the registration privacy notice and explicitly agree to necessary registration information being shared with the Polish Jamboree organizers and authorized WOSM members. This choice is not preselected.</label>
 ${challengeMarkup()}
 <div class="actions"><button id="edit">Back to Form</button><button class="primary" id="submit" ${formPreview||fieldProblems.length?'disabled':''}>${formPreview?'Submission Disabled in Preview':'Submit for CMT Review'}</button></div></div>`;
 mountChallenge();document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>navigate(Number(b.dataset.go)));$('#edit').onclick=()=>navigate(0);
 $('#submit').onclick=async()=>{
  if(busy)return;busy=true;
  try{
   const name=$('#consent-name').value.trim();
   if(name.length<3||name.length>150)throw Error('Enter the full name of the person giving consent.');
   if(!$('#consent').checked||!$('#health-consent').checked||!$('#gdpr-consent').checked)throw Error('Please review and explicitly accept all three consent decisions to submit.');
   values['form_only.consent_name']=name;
   values['form_only.consent']=$('#consent').checked;
   values['form_only.health_consent']=$('#health-consent').checked;
   values['form_only.gdpr_consent']=$('#gdpr-consent').checked;
   values.B=$('#gdpr-consent').checked?'Yes':'No';
   const j=await api('/api/drafts/submit',{reference,code:resumeCode,values,turnstileToken:challengeToken()});
   reference='';resumeCode='';values={};
   app.innerHTML=`<div class="card"><h2>Registration Submitted</h2><p>Your registration reference is <strong>${esc(j.reference)}</strong>.</p><p>The Contingent Management Team will review your information. Keep your original private recovery link. For 30 days you can use Continue My Registration to reopen and edit this registration. Changes must be resubmitted for CMT review.</p><button class="primary" id="another">Register Another Participant</button></div>`;
   $('#another').onclick=startPage;
  }catch(e){resetChallenge();msg(e.message,true);}
  finally{busy=false;}
 };
}
function loginPage(){app.innerHTML=`<div class="card"><h2>Private CMT Dashboard</h2><p class="intro">Only authorised contingent administrators may access registrations, exports or personal information.</p><div class="field"><label for="email">Administrator Email</label><input id="email" type="email" autocomplete="username"></div><div class="field"><label for="pass">Administrator Password</label><input id="pass" type="password" autocomplete="current-password"></div><div class="actions"><button class="primary" id="login">Sign In</button></div></div>`;$('#login').onclick=async()=>{try{await api('/api/admin/login',{email:$('#email').value.trim(),password:$('#pass').value});if(location.pathname==='/cmt/form-builder')await formBuilder();else await dashboard();}catch(e){msg(e.message,true)}};}
async function fileDownload(route,name,data={}){const r=await fetch(route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),credentials:'same-origin'});if(!r.ok){const j=await r.json();throw Error(j.error||'Download failed');}const batchId=r.headers.get('X-Export-Batch-Id');const sha256=r.headers.get('X-Export-SHA256');const blob=await r.blob(),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=batchId?'WSJ-Poland-Import-Batch-'+batchId+'.xlsx':name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);return {batchId,sha256};}
function parseDelimited(text,delimiter){
 const lines=[];let row=[],value='',quoted=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='"'){if(quoted&&text[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}
  else if(c===delimiter&&!quoted){row.push(value);value='';}
  else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(value);if(row.some(x=>x.trim()))lines.push(row);row=[];value='';}
  else value+=c;
 }
 if(quoted)throw Error('Unclosed quote in roster CSV');
 row.push(value);if(row.some(x=>x.trim()))lines.push(row);
 return lines;
}
function parseRosterImport(text){
 const raw=String(text||'').replace(/^\uFEFF/,'');
 if(raw.length>600000)throw Error('Roster file too large. Split the list into smaller CSV files.');
 const delim=(raw.split(/\r?\n/,1)[0].match(/\t/g)||[]).length?(String.fromCharCode(9)):',';
 const rows=parseDelimited(raw,delim);
 if(!rows.length)return [];
 const key=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const synonyms={
  name:['name','fullname','participantname','scoutname','firstnameandsurname'],
  jamboreeNumber:['jamboreenumber','jamboreeno','jamboreeid','wsjnumber','wsjnumberid'],
  identificationNumber:['idnumber','saidentitynumber','nationalidentitynumber','identificationnumber','participantid'],
  role:['role','participantrole','registrationrole','category'],
  troop:['troop','troopname','unit']
 };
 const headers=rows[0].map(key);
 const hasHeaders=headers.some(x=>synonyms.name.includes(x))&&headers.some(x=>synonyms.jamboreeNumber.includes(x)||synonyms.identificationNumber.includes(x));
 const position={};if(hasHeaders)for(const [name,candidates]of Object.entries(synonyms))position[name]=headers.findIndex(x=>candidates.includes(x));
 const data=hasHeaders?rows.slice(1):rows;
 return data.map((cells,i)=>{
  const get=(name,fallback)=>String(cells[hasHeaders?position[name]:fallback]||'').trim();
  const name=get('name',0),jamboreeNumber=get('jamboreeNumber',1),identificationNumber=get('identificationNumber',2),
   role=get('role',3)||'Youth Participants',troop=get('troop',4);
  if(!name)throw Error('Missing participant name in roster row '+(i+1));
  return {name,jamboreeNumber,identificationNumber,role,troop};
 });
}
const registrationStatusLabel=status=>status==='Needs correction'?'Awaiting Resubmission':status;
const rosterStatuses=['Outstanding','Draft','Submitted','Needs correction','Approved','Exported','Conflict','Missing identifiers'];
function rosterMatchLabel(r){return ({identity:'Matched by ID Number','jamboree-number':'Matched by Jamboree Number',both:'Matched by both identifiers',unmatched:'No matching registration found',conflict:'Identifiers match different registrations; CMT review required','missing-identifiers':'Supply an ID Number or Jamboree Number'})[r.matchMethod]||'Unknown match method';}
const cmtRegistrationStatuses=['Draft','Submitted','Needs correction','Approved','Exported'];
const cmtScreenNames={overview:'Dashboard',registrations:'Registrations',passports:'Passports & Visas',roster:'Participant roster',travel:'Contingent travel',allocations:'Bulk allocations',export:'Excel export',settings:'Settings'};
let cmtScreen='overview',cmtRegistrationFilter='',cmtRosterFilter='';
function cmtRoute(){const [screen,status]=location.hash.slice(1).split('/');return {screen:Object.hasOwn(cmtScreenNames,screen)?screen:'overview',status:cmtRegistrationStatuses.concat(rosterStatuses).find(s=>encodeURIComponent(s)===status)||''};}
function cmtNavigate(screen,status=''){
 const hash='#'+screen+(status?'/'+encodeURIComponent(status):'');
 if(location.hash!==hash)history.pushState(null,'',hash);
 cmtScreen=screen;if(screen==='registrations')cmtRegistrationFilter=status;if(screen==='roster')cmtRosterFilter=status;
 const change=$('#cmt-screen-nav');
 if(change){change.dispatchEvent(new Event('cmt-navigate'));}else dashboard();
}
window.addEventListener('popstate',()=>{if(location.pathname.replace(/\/$/,'')!=='/cmt')return;const route=cmtRoute();cmtScreen=route.screen;cmtRegistrationFilter=route.screen==='registrations'?route.status:'';cmtRosterFilter=route.screen==='roster'?route.status:'';const nav=$('#cmt-screen-nav');if(nav)nav.dispatchEvent(new Event('cmt-navigate'));else dashboard();});

const allocationLabels={CY:'First Schengen country of entry',DD:'Arrival location',DE:'Arrival date',DF:'Arrival time (SAST)',DG:'Arrival type',DH:'Arrival number / flight number',DJ:'Departure location',DK:'Departure date',DL:'Departure time (SAST)',DM:'Departure type',DN:'Departure number / flight number'};
function bulkAllocationMarkup(records,config){
 const travelField=f=>'<div class="field"><label for="alloc-'+esc(f.column)+'">'+esc(allocationLabels[f.column])+' · '+esc(f.column)+'</label><label class="allocation-apply"><input type="checkbox" data-alloc-apply="'+esc(f.column)+'"> Update this field</label>'+(f.options.length?'<select id="alloc-'+esc(f.column)+'" data-alloc-value="'+esc(f.column)+'">'+opts(f.options)+'</select>':'<input id="alloc-'+esc(f.column)+'" data-alloc-value="'+esc(f.column)+'" type="'+(['DE','DK'].includes(f.column)?'date':['DF','DL'].includes(f.column)?'time':'text')+'" maxlength="199">')+'</div>';
 return '<section data-cmt-screen="allocations" hidden><h3>Bulk allocations</h3><p class="intro">Assign patrols, arrival flights and departure flights separately. A participant can share a patrol with someone travelling on a different itinerary.</p><div class="record-tabs" aria-label="Allocation type">'+[['patrol','Patrols'],['arrival','Arrival flights'],['departure','Departure flights']].map(([k,l])=>'<button type="button" data-allocation-mode="'+k+'" aria-pressed="'+(k==='patrol')+'">'+l+'</button>').join('')+'</div><div class="allocation-layout"><div class="allocation-form"><section data-allocation-panel="patrol"><h4>Patrol assignment</h4><div class="field"><label for="alloc-E">Patrol ID · Excel E</label><input id="alloc-E" maxlength="199" list="allocation-patrols"><datalist id="allocation-patrols">'+[...new Set(records.map(r=>r.patrol).filter(Boolean))].map(p=>'<option value="'+esc(p)+'"></option>').join('')+'</datalist></div><label class="allocation-apply"><input type="checkbox" id="alloc-clear"> Clear selected patrol assignments</label></section><section data-allocation-panel="arrival" hidden><h4>Arrival itinerary</h4><div class="row">'+config.fields.filter(f=>['CY','DD','DE','DF','DG','DH'].includes(f.column)).map(travelField).join('')+'</div></section><section data-allocation-panel="departure" hidden><h4>Departure itinerary</h4><div class="row">'+config.fields.filter(f=>['DJ','DK','DL','DM','DN'].includes(f.column)).map(travelField).join('')+'</div></section><p class="note">Only checked travel fields change. A checked blank restores the contingent default. Times are SAST, converted on export.</p><button class="primary" id="allocation-save" type="button">Apply to selected participants</button><p id="allocation-result" role="status"></p></div><div class="allocation-list"><div class="row"><div class="field"><label for="allocation-search">Search participants</label><input id="allocation-search" type="search" placeholder="Name, number, troop, patrol, flight"></div><div class="field"><label for="allocation-troop">Troop</label><select id="allocation-troop">'+opts([...new Set(records.map(r=>r.troop).filter(Boolean))])+'</select></div></div><div class="actions"><button type="button" id="allocation-select">Select visible</button><button type="button" id="allocation-clear">Clear selection</button><strong id="allocation-count" aria-live="polite">0 selected</strong></div><div class="table-scroll"><table class="matrix allocation-table"><thead><tr><th>Select</th><th>Participant / troop</th><th>Patrol</th><th>Arrival</th><th>Departure</th></tr></thead><tbody>'+records.map((r,i)=>'<tr data-allocation-row="'+i+'"><td><input type="checkbox" data-allocation-ref="'+esc(r.reference)+'" aria-label="Select '+esc(r.name)+'"></td><td><strong>'+esc(r.name)+'</strong><small>'+esc([r.jamboreeNumber,r.troop,registrationStatusLabel(r.status)].filter(Boolean).join(' · '))+'</small></td><td>'+esc(r.patrol||'Unassigned')+'</td><td>'+esc([r.allocation?.DH,r.allocation?.DE,r.allocation?.DF].filter(Boolean).join(' · ')||'Not set')+'</td><td>'+esc([r.allocation?.DN,r.allocation?.DK,r.allocation?.DL].filter(Boolean).join(' · ')||'Not set')+'</td></tr>').join('')+'</tbody></table></div></div></div></section>';
}
function attachBulkAllocation(records){
 if(!$('#allocation-save'))return;
 let mode='patrol',saving=false;
 const boxes=()=>[...document.querySelectorAll('[data-allocation-ref]')];
 const count=()=>{$('#allocation-count').textContent=boxes().filter(x=>x.checked).length+' selected';};
 const filter=()=>{const term=$('#allocation-search').value.trim().toLowerCase(),troop=$('#allocation-troop').value;document.querySelectorAll('[data-allocation-row]').forEach(el=>{const r=records[Number(el.dataset.allocationRow)];el.hidden=!!(troop&&r.troop!==troop)||![r.name,r.jamboreeNumber,r.reference,r.troop,r.patrol,r.allocation?.DH,r.allocation?.DN].some(x=>String(x||'').toLowerCase().includes(term));if(el.hidden)el.querySelector('input').checked=false;});count();};
 const clear=()=>{boxes().forEach(x=>x.checked=false);count();};
 document.querySelectorAll('[data-allocation-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.allocationMode;clear();document.querySelectorAll('[data-allocation-mode]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));document.querySelectorAll('[data-allocation-panel]').forEach(x=>x.hidden=x.dataset.allocationPanel!==mode);});
 $('#allocation-search').oninput=filter;$('#allocation-troop').onchange=filter;
 boxes().forEach(b=>b.onchange=count);$('#allocation-clear').onclick=clear;$('#allocation-select').onclick=()=>{boxes().forEach(b=>{if(!b.closest('tr').hidden)b.checked=true;});count();};
 $('#allocation-save').onclick=async()=>{if(saving)return;try{
  const references=boxes().filter(x=>x.checked&&!x.closest('tr').hidden).map(x=>x.dataset.allocationRef),values={};
  if(!references.length)throw Error('Select at least one participant.');
  const clearPatrol=mode==='patrol'&&$('#alloc-clear').checked;
  if(mode==='patrol'){values.E=clearPatrol?'':$('#alloc-E').value.trim();if(!values.E&&!clearPatrol)throw Error('Enter a Patrol ID or explicitly clear it.');}
  else{document.querySelectorAll('[data-allocation-panel="'+mode+'"] [data-alloc-apply]:checked').forEach(x=>{values[x.dataset.allocApply]=$('#alloc-'+x.dataset.allocApply).value;});if(!Object.keys(values).length)throw Error('Choose at least one field to update.');}
  if(!window.confirm('Apply '+mode+' allocation to '+references.length+' selected participants? Existing values for the selected fields will be replaced.'))return;
  saving=true;$('#allocation-save').disabled=true;
  const result=await api('/api/admin/allocations',{mode,references,values,clear:clearPatrol,confirm:true});
  await dashboard();msg(result.updated.length+' participants updated; '+result.unchanged.length+' unchanged.');
 }catch(e){msg(e.message,true);}finally{saving=false;if($('#allocation-save'))$('#allocation-save').disabled=false;}};
}


function attachPassportCleanup(){
 const preview=$('#passport-cleanup-preview'),apply=$('#passport-cleanup-apply'),result=$('#passport-cleanup-result');
 if(!preview||!apply||!result)return;
 let scan=null,busy=false;
 preview.onclick=async()=>{
  if(busy)return;busy=true;preview.disabled=true;apply.disabled=true;scan=null;
  try{
   scan=await api('/api/admin/passports/cleanup-pending',{mode:'preview'});
   result.innerHTML='<p><strong>'+scan.count+' registrations · '+scan.documents+' passport entries to convert</strong></p>'+ (scan.count?'<div class="table-scroll"><table class="matrix"><thead><tr><th>Participant</th><th>Status</th><th>Passport to convert</th></tr></thead><tbody>'+scan.records.map(r=>'<tr><td>'+esc(r.name)+' <small>'+esc(r.reference)+'</small></td><td>'+esc(registrationStatusLabel(r.status))+'</td><td>'+esc(r.documents.join(', '))+'</td></tr>').join('')+'</tbody></table></div>':'<p class="note">No legacy PENDING entries found.</p>');
   apply.disabled=!scan.count;
  }catch(e){result.textContent=e.message;}finally{busy=false;preview.disabled=false;}
 };
 apply.onclick=async()=>{
  if(busy||!scan?.count)return;
  if(!window.confirm('Convert '+scan.documents+' legacy passport entries across '+scan.count+' registrations? Previous values are retained securely.'))return;
  busy=true;preview.disabled=true;apply.disabled=true;
  try{
   const done=await api('/api/admin/passports/cleanup-pending',{mode:'apply',confirm:true,token:scan.token});
   await dashboard();msg(done.updated+' registrations updated; '+done.documents+' passport entries converted.');
  }catch(e){result.textContent=e.message+' Scan again to continue.';scan=null;}finally{busy=false;preview.disabled=false;}
 };
}

async function dashboard(){try{const [data,checks,patrolData,troopData,rosterData,account,travelConfig]=await Promise.all([api('/api/admin/list'),api('/api/admin/export/check'),api('/api/admin/patrols'),api('/api/admin/troops'),api('/api/admin/roster').catch(()=>({records:[]})),api('/api/admin/me'),api('/api/admin/travel').catch(()=>({values:{},fields:[]}))]);const rr=data.records;const owner=account.user?.role==='owner';const canExport=owner||account.user?.role==='exporter';const canRoster=owner||account.user?.role==='reviewer';const screens=['overview','registrations',...(canRoster?['roster','passports']:[]),...(owner?['allocations','travel']:[]),...(canExport?['export']:[]),...(canRoster?['settings']:[])];
 app.innerHTML=`<div class="card"><header class="cmt-heading"><div><p class="cmt-kicker">26th World Scout Jamboree · South Africa</p><h2>CMT Administration</h2><p class="note">Private workspace · ${esc(account.user?.role||'')}</p></div><button id="logout">Sign Out</button></header><nav id="cmt-screen-nav" class="cmt-nav" aria-label="CMT sections">${screens.map(screen=>`<button type="button" data-cmt-nav="${screen}">${esc(cmtScreenNames[screen])}</button>`).join('')}</nav>
 <section data-cmt-screen="overview"><h3>Registration overview</h3><p class="intro">Monitor registration progress and open a list to review the records behind each total.</p><div class="cmt-stats"><button class="cmt-stat" data-cmt-target="registrations"><span>Total registrations</span><strong>${rr.length}</strong><small>View all registrations</small></button>${cmtRegistrationStatuses.map(status=>`<button class="cmt-stat" data-cmt-target="registrations" data-cmt-status="${esc(status)}"><span>${esc(registrationStatusLabel(status))}</span><strong>${rr.filter(r=>r.status===status).length}</strong><small>View registrations</small></button>`).join('')}</div>
 ${canRoster?`<h3>Contingent reconciliation</h3><div class="cmt-stats"><button class="cmt-stat" data-cmt-target="roster"><span>Expected participants</span><strong>${rosterData.records.length}</strong><small>View roster</small></button><button class="cmt-stat" data-cmt-target="roster"><span>Matched roster entries</span><strong>${rosterData.records.filter(r=>r.reference).length}</strong><small>View roster</small></button>${['Outstanding','Conflict','Missing identifiers'].map(status=>`<button class="cmt-stat" data-cmt-target="roster" data-cmt-status="${esc(status)}"><span>${esc(registrationStatusLabel(status))}</span><strong>${rosterData.records.filter(r=>r.status===status).length}</strong><small>View roster entries</small></button>`).join('')}</div><p class="note">Matched roster entries are not necessarily submitted registrations.</p>`:''}
 <h3>Registrations by role</h3><div class="cmt-role-stats">${schema.roles.map(role=>{const count=rr.filter(r=>r.role===role).length;return `<div class="cmt-role-row"><span>${esc(publicRoleName(role))}</span><progress max="${Math.max(1,rr.length)}" value="${count}"></progress><strong>${count}</strong></div>`;}).join('')}</div></section>
 <section data-cmt-screen="registrations" hidden><h3>Registrations</h3><div class="row"><div class="field"><label for="registration-search">Search registrations</label><input type="search" id="registration-search" placeholder="Name, reference or Jamboree Number"></div><div class="field"><label for="registration-status">Filter by status</label><select id="registration-status"><option value="">All statuses</option>${cmtRegistrationStatuses.map(status=>`<option value="${esc(status)}">${esc(registrationStatusLabel(status))}</option>`).join('')}</select></div></div><p id="registration-count" class="note" aria-live="polite"></p><div class="table-scroll"><table class="matrix"><thead><tr><th>${owner?'Select':''}</th><th>Reference</th><th>Participant</th><th>Jamboree No.</th><th>Role</th><th>Status</th><th>Missing fields</th><th>Action</th></tr></thead><tbody>${rr.map((r,i)=>`<tr data-registration-index="${i}"><td>${owner?`<input type="checkbox" data-delete-ref="${esc(r.reference)}" aria-label="Select ${esc(r.reference)}">`:''}</td><td>${esc(r.reference)}</td><td>${esc(r.name)}</td><td>${esc(r.jamboreeNumber||'')}</td><td>${esc(publicRoleName(r.role))}</td><td>${esc(registrationStatusLabel(r.status))}</td><td><button type="button" data-missing-record="${esc(r.reference)}" title="Show missing or invalid fields">${r.missing} · View</button>${r.passportPending?'<br><span class="pill">Passport pending</span>':''}</td><td><button data-record="${esc(r.reference)}">Review</button></td></tr>`).join('')}</tbody></table></div>${owner?'<div class="actions"><button type="button" id="selectsubmitted">Select All Submitted</button><button type="button" class="primary" id="approvechosen">Approve Selected</button><button type="button" id="clearselection">Clear Selection</button></div><p class="note">Bulk approval checks final submission and required fields. Ineligible records are skipped.</p><div id="bulk-approval-results" role="status"></div><div class="actions"><button type="button" id="selectdrafts">Select All Drafts</button><button type="button" id="deletechosen">Delete Selected Test Registrations</button></div><p class="note">Owner-only, permanent deletion. Selected records and their consent evidence are deleted after a typed confirmation. Verify your backup first.</p>':''}</section><section data-cmt-screen="roster" hidden><h3>Expected Participant Roster</h3><p class="note">Private CMT tracking list. Import a CSV/TSV exported from Excel with columns: Name, Jamboree Number, ID Number (optional), Role, Troop. Matching uses ID or Jamboree Number, never the name alone. Entries without either require identifiers. Conflicting matches require CMT review. Records are encrypted and kept out of Git.</p><div class="review-row"><span>Expected participants</span><strong>${rosterData.records.length}</strong></div><div class="review-row"><span>Matched registrations</span><strong>${rosterData.records.filter(r=>r.reference).length}</strong></div>${rosterStatuses.map(status=>`<div class="review-row"><span>${esc(registrationStatusLabel(status))}</span><strong>${rosterData.records.filter(r=>r.status===status).length}</strong></div>`).join('')}<div class="field"><label for="rosterstatus">Filter by status</label><select id="rosterstatus"><option value="">All statuses</option>${rosterStatuses.map(status=>`<option value="${esc(status)}">${esc(registrationStatusLabel(status))}</option>`).join('')}</select></div><div class="field"><label for="rostersearch">Search contingent roster</label><input id="rostersearch" type="search" placeholder="Search name, Jamboree Number, troop or status"></div><div class="table-scroll"><table class="matrix"><thead><tr><th>Expected Name</th><th>Jamboree Number</th><th>Role</th><th>Troop</th><th>Status</th><th>Match</th><th>Action</th></tr></thead><tbody>${rosterData.records.map((r,i)=>`<tr data-roster-index="${i}"><td>${esc(r.name)}</td><td>${esc(r.jamboreeNumber||'')}</td><td>${esc(publicRoleName(r.role))}</td><td>${esc(r.troop)}</td><td>${esc(registrationStatusLabel(r.status))}</td><td>${esc(rosterMatchLabel(r))}</td><td>${r.reference?`<button type="button" data-record="${esc(r.reference)}">Review</button>`:'—'}</td></tr>`).join('')}</tbody></table></div><div class="field"><label for="rosterfile">Upload full contingent roster (CSV or TSV from Excel)</label><input type="file" id="rosterfile" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"></div><div class="field"><label for="rosterimport">Or paste roster rows</label><textarea id="rosterimport" rows="5" placeholder="Name, Jamboree Number, ID Number, Role, Troop"></textarea></div><div class="field"><label for="rostermode">Import mode</label><select id="rostermode"><option value="append">Add / Update</option>${owner?'<option value="replace">Replace Master Roster</option>':''}</select></div><div id="roster-preview" aria-live="polite"></div><div class="actions"><button id="importroster">Preview Roster Import</button><button type="button" id="downloadrosterformat">Download CSV Import Template</button></div></section><section data-cmt-screen="passports" hidden><h3>Passports & Visas</h3><p class="note">Existing travel documents require confirmation of intended use. Visa answers are participant declarations, not travel clearance.</p>${owner?`<details class="record-validation"><summary>Legacy passport pending cleanup</summary><p class="note">Scan all registrations for the exact word PENDING entered as a passport number before the checkbox was introduced. Review the matches before converting them. Actual passport numbers, consent and registration statuses are not changed.</p><div class="actions"><button type="button" id="passport-cleanup-preview">Scan registrations</button><button type="button" class="primary" id="passport-cleanup-apply" disabled>Convert matching records</button></div><div id="passport-cleanup-result" aria-live="polite"></div></details>`:''}<div class="cmt-stats">${[['Awaiting confirmation',rr.filter(r=>!r.travelPassportChoice).length],['Separate passports',rr.filter(r=>r.travelPassportChoice==='No').length],['Passport pending',rr.filter(r=>r.passportPending).length]].map(([label,count])=>`<div class="cmt-stat"><span>${label}</span><strong>${count}</strong></div>`).join('')}</div><div class="field"><label for="passport-filter">Filter</label><select id="passport-filter"><option value="">All</option><option value="unconfirmed">Awaiting confirmation</option><option value="separate">Separate passports</option><option value="pending">Passport pending</option></select></div><div class="table-scroll"><table class="matrix"><thead><tr><th>Participant</th><th>SA border passport</th><th>Poland entry passport</th><th>Visa</th><th>Action</th></tr></thead><tbody>${rr.map((r,i)=>`<tr data-passport-index="${i}"><td>${esc(r.name)}</td><td>${esc(r.travelPassportChoice?r.saPassportCountry||'Pending':'Unconfirmed')}</td><td>${esc(r.polandPassportCountry||'Not recorded')}</td><td>${esc(r.visa||'Not answered')}${r.passportPending?' · Passport pending':''}</td><td><button data-record="${esc(r.reference)}">Review</button></td></tr>`).join('')}</tbody></table></div></section>${owner?bulkAllocationMarkup(rr,travelConfig):''}<section data-cmt-screen="travel" hidden>${owner?`<h3>Contingent Travel Configuration</h3><p class="note">Applies to existing and future registrations at export. Individual nonblank travel values take precedence. Enter dates and times in South African time; the export converts to Poland time.</p><div class="row">${travelConfig.fields.map(f=>`<div class="field"><label>${esc(f.column)} · ${esc(({CY:'First Schengen country of entry',DD:'Arrival location',DE:'Arrival date',DF:'Arrival time (SAST)',DG:'Arrival type',DH:'Arrival transport number',DJ:'Departure location',DK:'Departure date',DL:'Departure time (SAST)',DM:'Departure type',DN:'Departure transport number'})[f.column])}</label>${f.options.length?`<select data-default-travel="${esc(f.column)}"><option value="">Not configured</option>${f.options.map(o=>`<option value="${esc(o)}" ${o===travelConfig.values[f.column]?'selected':''}>${esc(o)}</option>`).join('')}</select>`:`<input data-default-travel="${esc(f.column)}" type="${['DE','DK'].includes(f.column)?'date':['DF','DL'].includes(f.column)?'time':'text'}" value="${esc(travelConfig.values[f.column]||'')}">`}</div>`).join('')}</div><button id="save-travel-defaults">Save Contingent Travel Configuration</button>` :''}</section><section data-cmt-screen="settings" hidden><h3>Administration settings</h3>${owner?`<div class="actions"><a class="buttonlink" href="/cmt/form-builder">Edit Field Labels</a><button type="button" id="manageusers">Manage Admin Users</button></div>`:''}<h3>Approved Troop Names</h3><p class="note">One official troop name per line. Patrol names remain separately assigned by CMT.</p><div class="field"><label for="troopnames">Troop Dropdown Options</label><textarea id="troopnames" rows="5">${esc(troopData.troops.join('\n'))}</textarea></div><button id="savetroops">Save Troops</button><h3>Patrol / Team Configuration</h3><p class="note">One option per line. These are the visible dropdown choices for new registrations.</p><div class="field"><label>Registration Role</label><select id="prole">${opts(schema.roles)}</select></div><div class="field"><label>Approved Patrol / Team Names</label><textarea id="pnames" rows="5"></textarea></div><button id="savepatrol">Save Options</button></section><section data-cmt-screen="export" hidden><h3>Registration Export</h3>${canExport?`<p class="note">Download registrations in the original Poland template. Shared travel defaults and individual overrides are included. Patrol IDs are left blank for manual allocation. Downloads do not change registration status.</p><div class="field"><label>Include registrations</label><div class="row">${['Draft','Submitted','Needs correction','Approved','Exported'].map(status=>`<label><input type="checkbox" data-export-status value="${esc(status)}" ${['Submitted','Approved','Exported'].includes(status)?'checked':''}> ${esc(registrationStatusLabel(status))}</label>`).join('')}</div></div><button type="button" class="primary" id="download-poland">Download Poland Excel</button>`:'<p class="note">Export access is restricted to authorised users.</p>'}</section></div>`;
 const filterRegistrations=()=>{const term=$('#registration-search').value.trim().toLowerCase(),status=$('#registration-status').value;let visible=0;document.querySelectorAll('[data-registration-index]').forEach(row=>{const r=rr[Number(row.dataset.registrationIndex)];row.hidden=Boolean(status&&r.status!==status)||![r.name,r.reference,r.jamboreeNumber,r.role,r.status,registrationStatusLabel(r.status)].some(v=>String(v||'').toLowerCase().includes(term));if(row.hidden){const box=row.querySelector('[data-delete-ref]');if(box)box.checked=false;}else visible++;});$('#registration-count').textContent=visible+' of '+rr.length+' registrations';};
 $('#registration-search').oninput=filterRegistrations;$('#registration-status').onchange=()=>{cmtRegistrationFilter=$('#registration-status').value;filterRegistrations();};
 attachBulkAllocation(rr);
 attachPassportCleanup();
 const showScreen=()=>{if(!screens.includes(cmtScreen))cmtScreen='overview';document.querySelectorAll('[data-cmt-screen]').forEach(section=>section.hidden=section.dataset.cmtScreen!==cmtScreen);document.querySelectorAll('[data-cmt-nav]').forEach(b=>{const active=b.dataset.cmtNav===cmtScreen;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});$('#registration-status').value=cmtRegistrationFilter;filterRegistrations();$('#rosterstatus').value=cmtRosterFilter;filterRoster();window.scrollTo(0,0);};
 $('#cmt-screen-nav').addEventListener('cmt-navigate',showScreen);
 document.querySelectorAll('[data-cmt-nav]').forEach(b=>b.onclick=()=>cmtNavigate(b.dataset.cmtNav));
 document.querySelectorAll('[data-cmt-target]').forEach(b=>b.onclick=()=>cmtNavigate(b.dataset.cmtTarget,b.dataset.cmtStatus||''));
 if($('#save-travel-defaults'))$('#save-travel-defaults').onclick=async()=>{try{const values=Object.fromEntries([...document.querySelectorAll('[data-default-travel]')].map(el=>[el.dataset.defaultTravel,el.value]));await api('/api/admin/travel',{values});msg('Contingent travel configuration saved');}catch(e){msg(e.message,true)}};
 $('#passport-filter').onchange=()=>{const f=$('#passport-filter').value;document.querySelectorAll('[data-passport-index]').forEach(row=>{const r=rr[Number(row.dataset.passportIndex)];row.hidden=f==='unconfirmed'?!!r.travelPassportChoice:f==='separate'?r.travelPassportChoice!=='No':f==='pending'?!r.passportPending:false;});};document.querySelectorAll('[data-record]').forEach(b=>b.onclick=()=>reviewRecord(b.dataset.record));document.querySelectorAll('[data-missing-record]').forEach(b=>b.onclick=()=>reviewRecord(b.dataset.missingRecord,true));$('#prole').onchange=()=>$('#pnames').value=(patrolData.patrols[$('#prole').value]||[]).join('\n');$('#savepatrol').onclick=async()=>{try{await api('/api/admin/patrols',{role:$('#prole').value,names:$('#pnames').value.split('\n').map(x=>x.trim()).filter(Boolean)});schema.patrols=(await api('/api/admin/patrols')).patrols;msg('Patrol options updated');}catch(e){msg(e.message,true)}};
 $('#savetroops').onclick=async()=>{try{const j=await api('/api/admin/troops',{troops:$('#troopnames').value.split('\n').map(x=>x.trim()).filter(Boolean)});schema.troops=j.troops;msg('Troop options saved');}catch(e){msg(e.message,true)}};
 $('#downloadrosterformat').onclick=()=>{const contents='Name,Jamboree Number,ID Number,Role,Troop\r\n';const blob=new Blob([contents],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='WSJ-Contingent-Roster-Import-Template.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);};
  const filterRoster=()=>{const term=$('#rostersearch').value.trim().toLowerCase(),status=$('#rosterstatus').value;document.querySelectorAll('[data-roster-index]').forEach(row=>{const r=rosterData.records[Number(row.dataset.rosterIndex)];row.hidden=Boolean(status&&r.status!==status)||!([r.name,r.jamboreeNumber,r.role,r.troop,r.status,registrationStatusLabel(r.status),rosterMatchLabel(r)].some(v=>String(v||'').toLowerCase().includes(term)));});};$('#rostersearch').oninput=filterRoster;$('#rosterstatus').onchange=()=>{cmtRosterFilter=$('#rosterstatus').value;filterRoster();};
 $('#importroster').onclick=async()=>{const button=$('#importroster');button.disabled=true;try{
 const file=$('#rosterfile').files?.[0],text=file?await file.text():$('#rosterimport').value,records=parseRosterImport(text),mode=$('#rostermode').value;
 if(!records.length||records.length>500)throw Error('Provide between 1 and 500 roster rows in one import.');
 const preview=await api('/api/admin/roster',{records,mode,preview:true}),p=$('#roster-preview'),q=preview.summary;
 p.innerHTML=`<h4>Import preview</h4><p>Existing roster: ${preview.previousCount} · Incoming: ${q.total}</p><p>Both: ${q.both} · ID: ${q.identity} · Jamboree number: ${q.jamboreeNumber} · Outstanding: ${q.outstanding} · Conflicts: ${q.conflict} · Missing identifiers: ${q.missingIdentifiers}</p><div class="table-scroll"><table class="matrix"><thead><tr><th>Participant</th><th>Jamboree No.</th><th>Match</th><th>Status</th><th>Reference</th></tr></thead><tbody>${preview.rows.map(r=>`<tr><td>${esc(r.name)}</td><td>${esc(r.jamboreeNumber)}</td><td>${esc(r.method)}</td><td>${esc(r.status)}</td><td>${esc(r.reference||'')}</td></tr>`).join('')}</tbody></table></div><details><summary>Existing registrations outside incoming roster (${preview.outside.length})</summary><ul>${preview.outside.map(r=>`<li>${esc(r.reference)} · ${esc(r.status)}</li>`).join('')}</ul></details><p class="note">Replacement changes only the expected roster. Registration records remain intact.</p><button type="button" id="confirm-roster-import">Confirm ${mode==='replace'?'Replacement':'Import'}</button>`;
 const confirmButton=$('#confirm-roster-import');if(mode==='replace'&&(q.conflict||q.missingIdentifiers)){confirmButton.disabled=true;return;}
 confirmButton.onclick=async()=>{if(mode==='replace'&&prompt('Type REPLACE ROSTER to replace the expected participant list. Registrations are preserved.')!=='REPLACE ROSTER')return;confirmButton.disabled=true;try{const response=await api('/api/admin/roster',{records,mode,token:preview.token,confirmation:mode==='replace'?'REPLACE ROSTER':''});await dashboard();msg('Imported '+response.imported+' expected contingent participants');}catch(e){msg(e.message,true);confirmButton.disabled=false;}};
 }catch(e){msg(e.message,true)}finally{button.disabled=false;}};
 if(owner){
 const selections=()=>[...document.querySelectorAll('[data-delete-ref]')];
 $('#selectsubmitted').onclick=()=>selections().forEach(box=>box.checked=!box.closest('tr').hidden&&rr.find(item=>item.reference===box.dataset.deleteRef)?.status==='Submitted');
 $('#clearselection').onclick=()=>selections().forEach(box=>box.checked=false);
 $('#approvechosen').onclick=async()=>{const button=$('#approvechosen');try{
  const references=selections().filter(box=>box.checked).map(box=>box.dataset.deleteRef);
  if(!references.length)throw Error('Select registrations to approve');
  if(!window.confirm('Approve eligible submitted registrations from the '+references.length+' selected records? Drafts and incomplete records will be skipped.'))return;
  button.disabled=true;
  const result=await api('/api/admin/registrations/approve',{references,confirm:true});
  await dashboard();
  const output=$('#bulk-approval-results');
  if(output){
   const summary=document.createElement('p');summary.textContent=result.approved.length+' approved; '+result.skipped.length+' skipped.';output.append(summary);
   for(const item of result.skipped){const row=document.createElement('p');row.textContent=item.reference+': '+item.reason+(item.errors?.length?' — '+item.errors.join('; '):'');output.append(row);}
  }
  msg(result.approved.length+' registrations approved; '+result.skipped.length+' skipped.',false);
 }catch(e){msg(e.message,true)}finally{button.disabled=false;}};
 $('#selectdrafts').onclick=()=>document.querySelectorAll('[data-delete-ref]').forEach(box=>box.checked=!box.closest('tr').hidden&&rr.find(item=>item.reference===box.dataset.deleteRef)?.status==='Draft');$('#deletechosen').onclick=async()=>{try{const references=[...document.querySelectorAll('[data-delete-ref]:checked')].map(x=>x.dataset.deleteRef);if(!references.length)throw Error('Select the test registrations to delete');const phrase='DELETE '+references.length+' REGISTRATIONS';const typed=window.prompt('This permanently deletes '+references.length+' selected registration(s), including any submitted records. Type exactly: '+phrase);if(typed!==phrase){msg('Deletion cancelled.');return;}const deleted=await api('/api/admin/registrations/delete',{references,confirm:typed,reason:'test-data-cleanup'});await dashboard();msg(deleted.deleted+' selected registrations permanently deleted.');}catch(e){msg(e.message,true)}};}
 if($('#manageusers'))$('#manageusers').onclick=userManager;$('#logout').onclick=async()=>{await api('/api/admin/logout',{});loginPage()};if($('#download-poland'))$('#download-poland').onclick=async()=>{const button=$('#download-poland');try{
 const statuses=[...document.querySelectorAll('[data-export-status]:checked')].map(el=>el.value);
 if(!statuses.length)throw Error('Select at least one registration status.');
 button.disabled=true;await fileDownload('/api/admin/export/preview','WSJ-Poland-Registrations.xlsx',{statuses});msg('Registration Excel downloaded. Registration statuses unchanged.');
 }catch(e){msg(e.message,true)}finally{button.disabled=false;}};
 showScreen();
 }catch(e){if(/login|required|access/i.test(e.message))loginPage();else msg(e.message,true)}}

function completionMarkup(report){
 if(!report)return '<h3>Registration Details</h3><p class="help">Completion report unavailable. Reload after the server update.</p>';
 const problem=x=>['Missing required','Invalid'].includes(x.status);
 const fields=report.sections.flatMap(s=>s.fields),missing=fields.filter(x=>x.status==='Missing required').length,invalid=fields.filter(x=>x.status==='Invalid').length,pending=fields.filter(x=>x.status==='Pending').length;
 const row=x=>'<div class="review-row completion-row" data-completion-status="'+esc(x.status)+'"><span>'+esc(x.label)+'</span><div><strong>'+esc(x.value===null?'—':x.value===true?'Yes':x.value===false?'No':x.value)+'</strong><span class="completion-badge" data-status="'+esc(x.status)+'">'+esc(x.status)+'</span></div></div>';
 return '<div class="record-metrics"><div><strong>'+missing+'</strong><span>Missing required</span></div><div><strong>'+invalid+'</strong><span>Invalid</span></div><div><strong>'+pending+'</strong><span>Pending</span></div></div><p class="note">Optional blanks and non-applicable questions do not block submission.</p>'+ (report.validationRestricted?'<p class="note">Sensitive medical fields and full validation messages are restricted to authorised roles.</p>':'<details class="record-validation"><summary>Submission validation issues ('+report.issues.length+')</summary>'+(report.issues.length?'<ul>'+report.issues.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'<p>No submission validation issues.</p>')+'</details>')+'<div class="record-filter"><button type="button" id="completion-missing">Missing / invalid</button><button type="button" id="completion-relevant">Applicable fields</button><button type="button" id="completion-all">All fields</button><button type="button" id="completion-expand">Expand sections</button></div><div class="accordion" id="completion-sections">'+report.sections.map(s=>'<details data-completion-section '+(s.fields.some(problem)?'open':'')+'><summary>'+esc(headingNames[s.section.slice(0,2)]||s.section)+' · '+s.fields.filter(problem).length+' missing / invalid</summary>'+s.fields.map(row).join('')+'</details>').join('')+'</div>';
}
function attachCompletion(){
 const box=$('#completion-sections');if(!box)return;
 const filter=mode=>{box.querySelectorAll('[data-completion-status]').forEach(row=>{const status=row.dataset.completionStatus;row.hidden=mode==='missing'?!['Missing required','Invalid'].includes(status):mode==='relevant'&&status==='Not applicable';});box.querySelectorAll('[data-completion-section]').forEach(sec=>{sec.hidden=![...sec.querySelectorAll('[data-completion-status]')].some(row=>!row.hidden);if(mode==='missing'&&!sec.hidden)sec.open=true;});for(const [id,key] of [['completion-missing','missing'],['completion-relevant','relevant'],['completion-all','all']])$('#'+id).setAttribute('aria-pressed',String(mode===key));};
 $('#completion-all').onclick=()=>filter('all');
 $('#completion-missing').onclick=()=>filter('missing');
 $('#completion-relevant').onclick=()=>filter('relevant');
 filter('relevant');
 $('#completion-expand').onclick=()=>box.querySelectorAll('details').forEach(d=>d.open=true);
}


function cmtEditPanel(r,ref){
 const group=new Map();for(const f of r.editableFields||[]){if(!group.has(f.section))group.set(f.section,[]);group.get(f.section).push(f);}
 const sections=[...group],problem=f=>['Missing required','Invalid'].includes(f.status),issues=(r.editableFields||[]).filter(problem).length;
 const row=(f,i,j)=>{const id='cmt-input-'+i+'-'+j,attr=' id="'+id+'" data-cmt-edit="'+esc(f.key)+'"';return '<div class="field record-edit-field" data-edit-problem="'+problem(f)+'"><label for="'+id+'">'+esc(f.label)+(problem(f)?' <span class="completion-badge" data-status="'+esc(f.status)+'">'+esc(f.status)+'</span>':'')+'</label>'+(f.boolean?'<select'+attr+'><option value="false" '+(!f.value?'selected':'')+'>No</option><option value="true" '+(f.value?'selected':'')+'>Yes</option></select>':f.choices?'<select'+attr+'>'+opts([...new Set([...f.choices,...(f.value?[f.value]:[])])],f.value)+'</select>':'<input'+attr+' value="'+esc(f.value)+'" maxlength="3000">')+'</div>';};
 app.innerHTML='<div class="card cmt-record cmt-editor"><button id="cmt-edit-cancel" class="cmt-back">← Back to record</button><header class="record-header"><div><p class="cmt-kicker">Edit participant</p><h2>'+esc(r.values.F)+' '+esc(r.values.G)+'</h2><p class="note">'+esc(ref)+' · '+esc(registrationStatusLabel(r.status))+'</p></div><span class="record-status">'+issues+' editable issues</span></header><p class="note">Save confirmed information only. Changes reset consent and submission. Save screening changes to reveal dependent questions.</p><div class="record-edit-layout"><nav class="record-edit-nav" aria-label="Edit sections">'+sections.map(([section,fields],i)=>'<button type="button" data-edit-tab="'+i+'" aria-pressed="false"><span>'+esc(headingNames[section.slice(0,2)]||section)+'</span>'+(fields.some(problem)?'<small>'+fields.filter(problem).length+' issues</small>':'')+'</button>').join('')+'</nav><div class="record-edit-body">'+sections.map(([section,fields],i)=>'<section data-edit-panel="'+i+'" hidden><h3>'+esc(headingNames[section.slice(0,2)]||section)+'</h3><div class="record-edit-grid">'+fields.map((f,j)=>row(f,i,j)).join('')+'</div></section>').join('')+'</div></div><footer class="record-savebar"><span id="cmt-edit-dirty" role="status">No unsaved changes</span><button id="cmt-edit-prev" type="button">Previous</button><button id="cmt-edit-next" type="button">Next</button><button class="primary" id="cmt-edit-save">Save Changes</button></footer></div>';
 let active=Math.max(0,sections.findIndex(([,fields])=>fields.some(problem)));
 const getPatch=()=>{const patch={};const inputs=new Map([...document.querySelectorAll('[data-cmt-edit]')].map(el=>[el.dataset.cmtEdit,el]));for(const f of r.editableFields){const el=inputs.get(f.key);const value=f.boolean?el.value==='true':el.value;if(value!==f.value)patch[f.key]=value;}return patch;};
 const dirty=()=>{const count=Object.keys(getPatch()).length;$('#cmt-edit-dirty').textContent=count?count+' unsaved change'+(count===1?'':'s'):'No unsaved changes';};
 const select=i=>{if(i<0||i>=sections.length)return;active=i;document.querySelectorAll('[data-edit-tab]').forEach(el=>el.setAttribute('aria-pressed',String(Number(el.dataset.editTab)===i)));document.querySelectorAll('[data-edit-panel]').forEach(el=>el.hidden=Number(el.dataset.editPanel)!==i);$('#cmt-edit-prev').disabled=i===0;$('#cmt-edit-next').disabled=i===sections.length-1;};
 document.querySelectorAll('[data-edit-tab]').forEach(el=>el.onclick=()=>select(Number(el.dataset.editTab)));
 document.querySelectorAll('[data-cmt-edit]').forEach(el=>{el.addEventListener('input',dirty);el.addEventListener('change',dirty);});
 $('#cmt-edit-prev').onclick=()=>select(active-1);$('#cmt-edit-next').onclick=()=>select(active+1);select(active);
 $('#cmt-edit-cancel').onclick=()=>{if(!Object.keys(getPatch()).length||window.confirm('Discard unsaved changes?'))reviewRecord(ref);};
 let saving=false;
 $('#cmt-edit-save').onclick=async()=>{if(saving)return;try{
  const patch=getPatch();if(!Object.keys(patch).length)return reviewRecord(ref);
  if(!window.confirm('Save verified changes? Any previous submission and consent will be reset.'))return;
  saving=true;$('#cmt-edit-save').disabled=true;
  await api('/api/admin/edit-fields',{reference:ref,revision:r.revision,values:patch});await reviewRecord(ref);msg('Changes saved. Fresh consent and final submission are required.');
 }catch(e){msg(e.message,true);}finally{saving=false;if($('#cmt-edit-save'))$('#cmt-edit-save').disabled=false;}};
}
function cmtConsentPanel(r,ref){
 app.innerHTML='<div class="card cmt-record cmt-consent-panel"><header class="record-header"><div><p class="cmt-kicker">Consent & submission</p><h2>Record Documented Consent</h2><p class="note">'+esc(r.values.F)+' '+esc(r.values.G)+' · '+esc(ref)+'</p></div></header><p class="help">Only use this screen if the participant or authorised legal guardian actually provided these separate consents for the current registration. Do not tick boxes based on assumptions. Keep the original evidence securely.</p><div class="field"><label>Full name of person giving consent</label><input id="cmt-consent-name"></div><div class="field"><label>Date consent was obtained</label><input id="cmt-consent-date" type="date"></div><div class="field"><label>Evidence reference (secure document reference or communication record)</label><textarea id="cmt-consent-evidence" maxlength="1000"></textarea></div>'+[['privacy','Confirmed acknowledgment of the current privacy notice'],['registration','Explicit registration consent received'],['health','Explicit medical and accessibility consent received'],['sharing','Explicit international Jamboree data sharing consent received'],['guardian','Legal guardian authority confirmed, if applicable'],['confirm','I confirm these decisions were actually received and the evidence is retained.']].map(([k,l])=>'<label class="consent"><input type="checkbox" id="cmt-consent-'+k+'"> '+esc(l)+'</label>').join('')+'<div class="actions"><button id="cmt-consent-cancel">Cancel</button><button class="primary" id="cmt-consent-save">Record Consent & Submit for Review</button></div></div>';
 $('#cmt-consent-cancel').onclick=()=>reviewRecord(ref);
 $('#cmt-consent-save').onclick=async()=>{try{await api('/api/admin/record-consent',{reference:ref,revision:r.revision,name:$('#cmt-consent-name').value,consentDate:$('#cmt-consent-date').value,evidence:$('#cmt-consent-evidence').value,privacyAcknowledged:$('#cmt-consent-privacy').checked,registrationConsent:$('#cmt-consent-registration').checked,healthConsent:$('#cmt-consent-health').checked,sharingConsent:$('#cmt-consent-sharing').checked,guardianAuthority:$('#cmt-consent-guardian').checked,confirm:$('#cmt-consent-confirm').checked});await reviewRecord(ref);msg('Documented consent recorded. Registration submitted for CMT review.');}catch(e){msg(e.message,true);}};
}

async function reviewRecord(ref,missingOnly=false){try{const [r,account]=await Promise.all([api('/api/admin/record',{reference:ref}),api('/api/admin/me')]);const v=r.values;const owner=account.user?.role==='owner',canAllocate=owner||account.user?.role==='reviewer';let travel='DD DE DF DG DH DJ DK DL DM DN'.split(' ');app.innerHTML=`<div class="card cmt-record"><button id="dashboard" class="cmt-back">← Registrations</button><header class="record-header"><div><p class="cmt-kicker">Participant record</p><h2>${esc(v.F)} ${esc(v.G)}</h2><p class="note">${esc(ref)} · ${esc(publicRoleName(v.A))}</p><p class="note">Jamboree No. ${esc(v['form_only.jamboree_number']||'Not assigned')}${v['form_only.troop_name']?' · '+esc(v['form_only.troop_name']):''}</p><span class="record-status">${esc(registrationStatusLabel(r.status))}</span></div><div class="record-header-actions">${owner?'<button class="primary" id="cmt-edit-registration">Edit Registration</button>':''}</div></header><nav class="record-tabs" aria-label="Record sections">${[['details','Registration details'],['workflow','Consent & status'],['recovery','Recovery & history'],['allocations','Travel & allocations']].map(([key,label])=>`<button type="button" data-record-tab="${key}" aria-pressed="${key==='details'}">${label}</button>`).join('')}</nav><section data-record-panel="recovery" hidden><h3>Recovery & history</h3>${account.user?.role==='owner'&&['Draft','Needs correction','Submitted','Approved','Exported'].includes(r.status)?`<h3>Registration Recovery</h3><p class="help">Verify the participant or authorised guardian before generating credentials. Either action replaces the old link. Links expire after 30 days.</p><div class="actions"><button id="recovery-resend">Resend Recovery Email</button><button id="recovery-generate">Generate Private Recovery Link</button></div><div id="admin-recovery-result"></div>`:''}${r.amendments?.length?`<h3>Amendment history</h3><p class="note">Earlier registration versions are retained encrypted.</p>${r.amendments.map(x=>`<div class="review-row"><span>${esc(x.created_at)}</span><strong>${esc(registrationStatusLabel(x.previous_status))} → Awaiting Resubmission</strong></div>`).join('')}`:''}<p class="note">Recovery credentials and historical versions are confidential.</p></section><section data-record-panel="details">${v['form_only.passport_pending']===true?'<div class="help"><strong>Passport pending</strong> · Placeholder number and dates are not actual travel document information. Request an updated registration when the passport is issued.</div>':''}${completionMarkup(r.completion)}</section><section data-record-panel="allocations" hidden><h3>Travel document allocation</h3><p class="note">${esc(v['form_only.same_travel_passport']==='Yes'?'Same passport for both borders':v['form_only.same_travel_passport']==='No'?'Separate passports':'Awaiting confirmation')}</p><p class="note">Individual passport answers are under Registration details.</p><h3>Administrative Allocations</h3><div class="field"><label>Jamboree Number (CMT identifier; not a separate Poland Excel column)</label><input id="jamboree-admin" maxlength="40" value="${esc(v['form_only.jamboree_number']||'')}"></div><div class="field"><label>Patrol / Team Assignment (Excel E)</label><input id="patrol" value="${esc(v.E||'')}"></div><div class="field"><label>First Schengen Country of Entry (Excel CY)</label><input id="entry" placeholder="${esc(r.travelDefaults?.CY||'')}" value="${esc(v.CY||'')}"></div><h3>Admin-only Arrival & Departure</h3><p class="note">Leave an individual travel field blank to inherit the contingent default shown as a placeholder. Enter a value to override it. Dates and times are SAST.</p><div class="row">${travel.map(c=>`<div class="field"><label>${esc(c)} · ${esc(schema.travelLabels?.[c]||c)}</label><input data-travel="${c}" placeholder="${esc(r.travelDefaults?.[c]||'')}" value="${esc(v[c]||'')}"></div>`).join('')}</div><div class="actions">${canAllocate?'<button id="saveRecord">Save Admin Fields</button>':'<p class="note">Read-only allocations</p>'}</div></section><section data-record-panel="workflow" hidden><h3>Consent & submission</h3><p class="note">Current status: ${esc(registrationStatusLabel(r.status))}</p><p>Registration answers must pass validation and consent must be documented before approval.</p>${owner?`<div class="record-workflow"><div><h4>Documented consent</h4><p class="note">Use only when the participant or authorised guardian has actually supplied the required consent.</p>${['Draft','Needs correction'].includes(r.status)?'<button id="cmt-record-consent">Record Documented Consent</button>':'<p class="note">Reopen the record before recording fresh consent.</p>'}</div><div><h4>Participant amendments</h4><p class="note">Reopening a submitted registration requires a fresh submission.</p><button id="correction">Reopen for Participant Amendment</button> ${r.status==='Needs correction'?'<button id="issuecode">Issue Correction Code</button>':''}</div><div><h4>CMT approval</h4><p class="note">Only approve a complete, submitted record after review.</p><button class="primary" id="approve" ${['Submitted','Needs correction'].includes(r.status)?'':'disabled'}>Approve</button></div></div>`:'<p class="note">Status changes are restricted to CMT owners.</p>'}</section></div>`;
 const selectRecordTab=key=>{document.querySelectorAll('[data-record-panel]').forEach(el=>el.hidden=el.dataset.recordPanel!==key);document.querySelectorAll('[data-record-tab]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.recordTab===key)));};
 document.querySelectorAll('[data-record-tab]').forEach(el=>el.onclick=()=>selectRecordTab(el.dataset.recordTab));
 if(!canAllocate)document.querySelectorAll('[data-record-panel="allocations"] input').forEach(el=>el.readOnly=true);
 if($('#cmt-edit-registration'))$('#cmt-edit-registration').onclick=()=>cmtEditPanel(r,ref);if($('#cmt-record-consent'))$('#cmt-record-consent').onclick=()=>cmtConsentPanel(r,ref);
 attachCompletion();if(missingOnly&&$('#completion-missing')){$('#completion-missing').click();$('#completion-missing').scrollIntoView({block:'center'});}
 if($('#recovery-resend')){
  let recovering=false;
  const recover=async mode=>{
   if(recovering)return;
   if(!window.confirm('Confirm you have verified the participant or authorised guardian. This will replace their previous recovery link. Continue?'))return;
   recovering=true;
   const emailButton=$('#recovery-resend'),linkButton=$('#recovery-generate'),result=$('#admin-recovery-result');
   emailButton.disabled=true;linkButton.disabled=true;result.replaceChildren();
   try{
    const j=await api('/api/admin/recovery',{reference:ref,mode,confirm:true});
    if(mode==='email'){msg('Amazon SES accepted the replacement recovery email. Ask the participant to check their inbox and spam folder.');}
    else{
     const label=document.createElement('p');label.textContent='Private link (shown only here). Share only with the verified recipient.';
     const input=document.createElement('input');input.type='text';input.readOnly=true;input.value=j.link;
     const copy=document.createElement('button');copy.textContent='Copy Recovery Link';
     copy.onclick=async()=>{try{await navigator.clipboard.writeText(input.value);msg('Private recovery link copied. Share securely.');}catch{input.select();msg('Select and copy the private link manually.');}};
     const hide=document.createElement('button');hide.textContent='Hide Link';hide.onclick=()=>result.replaceChildren();
     result.append(label,input,copy,hide);
     msg('Replacement recovery link generated. Previous credentials revoked.');
    }
   }catch(e){msg(e.message,true);}finally{recovering=false;emailButton.disabled=false;linkButton.disabled=false;}
  };
  $('#recovery-resend').onclick=()=>recover('email');$('#recovery-generate').onclick=()=>recover('link');
 }
 $('#dashboard').onclick=dashboard;if($('#saveRecord'))$('#saveRecord').onclick=async()=>{try{const patch={E:$('#patrol').value,CY:$('#entry').value,'form_only.jamboree_number':$('#jamboree-admin').value.trim()};document.querySelectorAll('[data-travel]').forEach(el=>patch[el.dataset.travel]=el.value);await api('/api/admin/update',{reference:ref,values:patch});msg('Administrative changes saved');}catch(e){msg(e.message,true)}};
 if($('#issuecode'))$('#issuecode').onclick=async()=>{try{const j=await api('/api/admin/correction-code',{reference:ref});window.prompt('This code is shown once. Copy and share privately with participant:',`Reference: ${j.reference}\nCode: ${j.code}\nExpires: ${j.expires}`);msg('Correction code generated. Share it securely.');}catch(e){msg(e.message,true)}};if($('#correction'))$('#correction').onclick=async()=>{if(!window.confirm('Reopen this registration? Previous information will be preserved and the participant must resubmit.'))return;try{await api('/api/admin/status',{reference:ref,status:'Needs correction'});await reviewRecord(ref);msg('Registration reopened. Use Resend Recovery Email or Generate Private Recovery Link to provide access.');}catch(e){msg(e.message,true)}};if($('#approve'))$('#approve').onclick=()=>api('/api/admin/status',{reference:ref,status:'Approved'}).then(dashboard).catch(e=>msg(e.message,true));
 }catch(e){msg(e.message,true)}}
async function userManager(){
 try{
  const result=await api('/api/admin/users');
  app.innerHTML=`<div class="card"><button id="backadmin">← Dashboard</button>
  <h2>CMT User Management</h2><p class="intro">Owner-only: create accounts, assign permissions, activate or deactivate, and reset passwords. The last active owner cannot be removed.</p>
  <div class="table-scroll"><table class="matrix"><thead><tr><th>Email</th><th>Role</th><th>Active</th><th>New Password</th><th>Action</th></tr></thead><tbody>
  ${result.users.map(u=>`<tr><td>${esc(u.email)}</td><td><select data-role="${u.id}">${['owner','reviewer','medical','exporter'].map(r=>`<option value="${r}" ${u.role===r?'selected':''}>${r}</option>`).join('')}</select></td><td><input type="checkbox" data-active="${u.id}" ${u.active?'checked':''}></td><td><input type="password" data-password="${u.id}" placeholder="Leave blank to keep existing" autocomplete="new-password"></td><td><button data-update-user="${u.id}">Save User</button></td></tr>`).join('')}
  </tbody></table></div>
  <h3>Create CMT User</h3>
  <div class="field"><label>Email</label><input id="newemail" type="email"></div>
  <div class="field"><label>Role</label><select id="newrole">${opts(['owner','reviewer','medical','exporter'])}</select></div>
  <div class="field"><label>Temporary Password (14+ characters)</label><input id="newpass" type="password" autocomplete="new-password"></div>
  <div class="actions"><button class="primary" id="addadmin">Create User</button></div>
  </div>`;
  $('#backadmin').onclick=dashboard;
  document.querySelectorAll('[data-update-user]').forEach(button=>button.onclick=async()=>{
   try{
    const id=Number(button.dataset.updateUser);
    const password=document.querySelector('[data-password="'+id+'"]').value;
    const payload={id,role:document.querySelector('[data-role="'+id+'"]').value,active:document.querySelector('[data-active="'+id+'"]').checked};
    if(password)payload.password=password;
    await api('/api/admin/users/manage',payload);
    await userManager();msg('CMT user updated; existing login sessions for that user were revoked.');
   }catch(e){msg(e.message,true)}
  });
  $('#addadmin').onclick=async()=>{
   try{
    await api('/api/admin/users',{email:$('#newemail').value.trim(),role:$('#newrole').value,password:$('#newpass').value});
    await userManager();msg('CMT user created');
   }catch(e){msg(e.message,true)}
  };
 }catch(e){msg(e.message,true)}
}
async function formBuilder(){try{const r=await api('/api/admin/form-fields');const name=await api('/api/admin/me');app.innerHTML=`<div class="card"><button id="backadmin">← Dashboard</button><h2>Form Label Manager</h2><p class="intro">Edit only participant-facing labels. Original Excel columns, dropdown export identifiers, approved requirements and conditional logic cannot be changed here.</p><div class="field"><label>Filter field</label><input id="filter" placeholder="Search by label, column or section"></div><div id="editable"></div></div>`;$('#backadmin').onclick=dashboard;const draw=()=>{const q=$('#filter').value.toLowerCase();$('#editable').innerHTML=r.fields.filter(x=>`${x.section} ${x.column} ${x.label}`.toLowerCase().includes(q)).slice(0,60).map(f=>`<div class="field field-edit"><label>${esc(f.column)} · ${esc(f.section)}</label><div class="row"><input data-edit="${esc(f.column)}" value="${esc(f.label)}"><button data-save-label="${esc(f.column)}">Save Label</button></div><small>Source field: ${esc(f.original||'')}</small></div>`).join('');document.querySelectorAll('[data-save-label]').forEach(b=>b.onclick=async()=>{try{await api('/api/admin/form-fields',{column:b.dataset.saveLabel,label:document.querySelector(`[data-edit="${b.dataset.saveLabel}"]`).value});msg('Updated '+b.dataset.saveLabel+' display label');}catch(e){msg(e.message,true)}});};$('#filter').oninput=draw;draw();}catch(e){if(/login|required/i.test(e.message))loginPage();else msg(e.message,true)}}
(async()=>{try{schema=await api('/api/schema');schema.countries=(await api('/api/countries')).countries;if(location.pathname==='/cmt/form-builder')await formBuilder();else if(location.pathname.startsWith('/cmt')){const route=cmtRoute();cmtScreen=route.screen;cmtRegistrationFilter=route.screen==='registrations'?route.status:'';cmtRosterFilter=route.screen==='roster'?route.status:'';await dashboard();}else {
 startPage();
 if(emailedResume){
  const match=/^(WSJ-[A-Z0-9-]{6,80})\.([A-Za-z0-9_-]{24,256})$/.exec(emailedResume);
  if(match){
   $('#ref').value=match[1];$('#secret').value=match[2];
   $('#resume-registration-heading').textContent='Resume From Your Email';
   const info=$('#resume-registration-heading').nextElementSibling;
   if(info)info.textContent='Your private link is ready. Complete the security check, then select Continue My Registration. Submitted or approved registrations will reopen for amendment and must be resubmitted.';
   $('#resume').textContent='Continue My Registration';
  }else msg('This resume link is invalid. Request help from CMT or use your saved reference and code.',true);
 }
}
}catch(e){msg(e.message,true)}})();
