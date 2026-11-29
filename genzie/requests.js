(() => {
'use strict';
const $=id=>document.getElementById(id),api=window.GenzieAPI,key='genzie.account.request';
const valid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[0-9a-f]{64}$/;
let receipt=localStorage.getItem(key)||'',busy=false,code='',polling=false,phase='';
if(!valid.test(receipt))receipt='';
function parts(){const [id,token]=receipt.split('.');return {id,token};}
function save(value){localStorage.setItem(key,value);receipt=value;}
function render(data){
 phase=data.status;
 $('request-form').hidden=true;$('request-tracking').hidden=false;$('receipt-key').value=receipt;
 $('request-heading').textContent='Prośba: '+data.nickname;
 $('request-detail').textContent=({pending:'Prośba została wysłana. Czekamy na decyzję administratora.',approved:'Witaj w ekipie! Twoje konto jest gotowe.',rejected:'Administrator odrzucił prośbę.',revoked:'Dostęp do tego konta został wyłączony.'})[data.status]||'Sprawdź status później.';
 $('request-note').textContent=data.note||'';
 $('approved-account').hidden=data.status!=='approved';
 code=data.code||'';$('approved-code').value=code;
 $('request-again').hidden=!['rejected','revoked'].includes(data.status);
}
async function refresh(){
 if(!receipt||polling)return;polling=true;$('request-refresh').disabled=true;
 try{const {id,token}=parts();render(await api('request_status',token,'',id));$('request-status').textContent='';}
 catch(error){$('request-status').textContent=error.message;}
 finally{polling=false;$('request-refresh').disabled=false;}
}
$('request-form').onsubmit=async event=>{
 event.preventDefault();if(busy)return;busy=true;$('request-send').disabled=true;
 try{
  const nickname=$('request-nick').value.trim(),message=$('request-message').value.trim();if(!nickname)throw Error('Wpisz pseudonim.');
  if(!receipt){const bytes=crypto.getRandomValues(new Uint8Array(32));save(crypto.randomUUID()+'.'+[...bytes].map(n=>n.toString(16).padStart(2,'0')).join(''));}
  const {id,token}=parts();const data=await api('request_account',token,JSON.stringify({nickname,message}),id);
  render(data);$('request-status').textContent='Zapisz swój klucz prośby poniżej. Status jest też zapamiętany w tej przeglądarce.';
 }catch(error){$('request-status').textContent=error.message;}
 finally{busy=false;$('request-send').disabled=false;}
};
$('recover-form').onsubmit=async event=>{
 event.preventDefault();const value=$('recover-key').value.trim();
 if(!valid.test(value)){$('request-status').textContent='Wklej cały klucz prośby.';return;}
 try{const [id,token]=value.split('.');const data=await api('request_status',token,'',id);save(value);render(data);$('recover-key').value='';$('request-status').textContent='Wczytano prośbę.';}
 catch(error){$('request-status').textContent=error.message;}
};
async function copy(value,fallback){
 try{await navigator.clipboard.writeText(value);$('request-status').textContent='Skopiowano.';}
 catch{fallback.focus();fallback.select();$('request-status').textContent='Zaznaczono tekst. Skopiuj go ręcznie.';}
}
$('copy-receipt').onclick=()=>copy(receipt,$('receipt-key'));
$('copy-code').onclick=()=>copy(code,$('approved-code'));
$('show-code').onclick=()=>{const field=$('approved-code');field.type=field.type==='password'?'text':'password';$('show-code').textContent=field.type==='password'?'Pokaż kod':'Ukryj kod';};
$('use-code').onclick=async()=>{
 $('use-code').disabled=true;
 try{const data=await api('login',code);localStorage.setItem('genzie.board.session',data.session);location.assign('/genzie/');}
 catch(error){$('request-status').textContent=error.message;$('use-code').disabled=false;}
};
$('request-refresh').onclick=refresh;
$('request-again').onclick=()=>{save('');phase='';code='';$('approved-code').value='';$('request-tracking').hidden=true;$('request-form').hidden=false;$('request-status').textContent='';};
if(receipt)refresh();
setInterval(()=>{if(receipt&&phase==='pending'&&!document.hidden)refresh();},30000);
})();