const form=document.querySelector('#upload'), notice=document.querySelector('#notice'), button=document.querySelector('#submit'), history=document.querySelector('#history');
const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
async function json(response){const data=await response.json();if(!response.ok)throw new Error(data.error||'Request failed');return data;}
async function refresh(){
 const data=await json(await fetch('/api/admin/v2/imports',{credentials:'same-origin',cache:'no-store'}));
 history.replaceChildren();
 if(!data.batches.length){history.textContent='No imports yet.';return;}
 const table=document.createElement('table'), head=table.createTHead().insertRow();
 for(const label of ['Batch','Source','Imported','Rows','Pending review']){const th=document.createElement('th');th.textContent=label;head.append(th);}
 const body=table.createTBody();
 for(const b of data.batches){const row=body.insertRow();for(const v of [b.id,b.source,b.created_at,b.row_count,b.pending_count||0])row.insertCell().textContent=String(v);}
 history.append(table);
}
form.addEventListener('submit',async e=>{
 e.preventDefault();const source=document.querySelector('#source').value,file=document.querySelector('#workbook').files[0];
 if(!['adult','youth','solidarity'].includes(source)||!file||!/\.xlsx$/i.test(file.name)||file.size>5*1024*1024){notice.textContent='Select a valid XLSX workbook of up to 5 MiB.';return;}
 button.disabled=true;notice.textContent='Validating workbook and staging encrypted source rows…';
 try{
  const result=await json(await fetch('/api/admin/v2/imports/'+source,{method:'POST',credentials:'same-origin',headers:{'Content-Type':mime},body:file}));
  const s=result.summary;notice.textContent=(result.repeated?'Already staged':'Staged successfully')+' — batch '+result.id+', '+s.rows+' nonempty rows, '+s.incompleteNames+' with incomplete names. '+s.formulaCells+' formula cells found. '+(s.auxiliarySheets.length?'Auxiliary sheets not imported: '+s.auxiliarySheets.join(', ')+'. ':'')+' No participant records changed.';
  await refresh();
 }catch(error){notice.textContent=error.message;}finally{button.disabled=false;}
});
refresh().catch(e=>{notice.textContent=e.message;});