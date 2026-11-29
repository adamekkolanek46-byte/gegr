(() => {
'use strict';
const endpoint='https://hldahabandnjzgympxlf.supabase.co/rest/v1/rpc/genzie_board';
const apiKey='sb_publishable_R7nCOfJydmt6Qw6pet9KMA_TE0KJo3I';
const key='genzie.admin.session';
const nativeFetch=window.fetch.bind(window);
const gatePage=location.pathname==='/zamkniete.html';
const readToken=()=>{try{return localStorage.getItem(key)||'';}catch{return '';}};
let state=null,checking=false;
const ready=new Promise(resolve=>{window.__genzieGateReady=resolve;});
function destination(){
 const value=new URLSearchParams(location.search).get('return')||'/';
 try{const url=new URL(value,location.origin);return url.origin===location.origin&&url.pathname!=='/zamkniete.html'?url.pathname+url.search+url.hash:'/';}catch{return '/';}
}
async function api(op,credential='',input_text=''){
 const response=await nativeFetch(endpoint,{method:'POST',cache:'no-store',headers:{apikey:apiKey,'Content-Type':'application/json'},body:JSON.stringify({op,credential,input_text,request_id:null}),signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('Nie można sprawdzić dostępu. Spróbuj ponownie.');
 const data=await response.json();
 if(data.error)throw Error(({bad_code:'Niepoprawny kod administratora.',limited:'Za dużo prób. Spróbuj ponownie za 15 minut.',denied:'Dostęp tylko dla administratora.'})[data.error]||'Nie udało się zalogować.');
 return data;
}
function lock(){
 window.__genzieGateReady(false);
 const target=location.pathname+location.search+location.hash;
 location.replace('/zamkniete.html?return='+encodeURIComponent(target));
}
async function check(){
 if(checking)return;checking=true;
 try{
  const token=readToken();
  const result=await api('site_status',token);
  if(typeof result.closed!=='boolean'||typeof result.admin!=='boolean')throw Error('Nie można sprawdzić dostępu.');
  state={...result,token};
  if(gatePage){
   if(!state.closed||state.admin)location.replace(destination());
   else document.getElementById('gate-status').textContent='';
  }else if(!state.closed||state.admin){
   document.getElementById('genzie-gate-pending')?.remove();
   window.__genzieGateReady(true);
  }else lock();
 }catch(error){
  state=null;
  if(gatePage)document.getElementById('gate-status').textContent=error.message;
  else lock();
 }finally{checking=false;}
}
if(!gatePage){
 window.fetch=async(input,options)=>{
  const url=typeof input==='string'?input:input?.url;
  if(url===endpoint){
   if(!await ready)throw Error('Strona jest zamknięta.');
   let opts=options;
   if(state?.closed&&state.admin&&typeof options?.body==='string'){
    const body=JSON.parse(options.body);
    if(!['login','admin_login'].includes(body.op)){
     body.credential=state.token;opts={...options,body:JSON.stringify(body)};
    }
   }
   const response=await nativeFetch(input,opts);
   if(state?.closed&&state.admin&&typeof opts?.body==='string'&&JSON.parse(opts.body).op==='logout'&&response.ok){
    const result=await response.clone().json();
    if(result.ok){try{localStorage.removeItem(key);}catch{}check();}
   }
   return response;
  }
  return nativeFetch(input,options);
 };
}else{
 document.addEventListener('DOMContentLoaded',()=>{
  document.getElementById('gate-form').addEventListener('submit',async event=>{
   event.preventDefault();
   const button=document.getElementById('gate-submit'),field=document.getElementById('gate-pin'),status=document.getElementById('gate-status');
   button.disabled=true;status.textContent='Sprawdzanie kodu…';
   try{
    const data=await api('admin_login',field.value.trim());
    field.value='';
    if(data.admin!==true||!data.session)throw Error('Dostęp tylko dla administratora.');
    localStorage.setItem(key,data.session);
    location.replace(destination());
   }catch(error){status.textContent=error.message;}
   finally{button.disabled=false;}
  });
  document.getElementById('gate-retry').onclick=check;
  check();
 });
}
if(!gatePage)check();
setInterval(()=>{if(!document.hidden)check();},15000);
window.addEventListener('pageshow',()=>check());
window.addEventListener('storage',event=>{if(event.key===key)check();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
})();