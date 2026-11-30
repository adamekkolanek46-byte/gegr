(() => {
'use strict';
const $=id=>document.getElementById(id);
const api=async(op,credential='',input_text='',request_id=null)=>{
 const endpoint=op.startsWith('halloween_')?'genzie_halloween':['albums','album_open','album_create','album_visibility','album_delete','friends','friend_request','friend_accept','friend_remove'].includes(op)?'genzie_social':'genzie_board';
 const response=await fetch('https://hldahabandnjzgympxlf.supabase.co/rest/v1/rpc/'+endpoint,{method:'POST',cache:'no-store',headers:{apikey:'sb_publishable_R7nCOfJydmt6Qw6pet9KMA_TE0KJo3I','Content-Type':'application/json'},body:JSON.stringify({op,credential,input_text,request_id}),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Nie udało się połączyć. Spróbuj ponownie.');
 const data=await response.json();
 if(data.error)throw Error(({invalid_image:'Sprawdź format i liczbę zdjęć.',album_limit:'Możesz utworzyć maksymalnie 20 albumów.',suspended:'Konto jest zawieszone.',bad_code:'Niepoprawny kod.',limited:'Za dużo prób logowania. Spróbuj za 15 minut.',request_limited:'Za dużo próśb. Spróbuj ponownie za godzinę.',taken:'Ten pseudonim jest już zajęty lub czeka na akceptację.',denied:'Brak uprawnień.',invalid:'Sprawdź wpisane dane.',not_found:'Nie znaleziono prośby. Sprawdź swój klucz.',expired:'Zaloguj się ponownie.'})[data.error]||'Nie udało się wykonać operacji.');
 return data;
};
window.GenzieAPI=api;
const promo=$('join-promo');
if($('feed')){
 if(promo)new MutationObserver(()=>{promo.hidden=!$('account-bar').hidden;}).observe($('account-bar'),{attributes:true,attributeFilter:['hidden']});
 return;
}
const key='genzie.board.session';let token=localStorage.getItem(key)||'',busy=false;
function paint(me){
 $('login-box').hidden=!!me;$('account-bar').hidden=!me;$('identity').textContent=me?.nickname||'';
 $('classic-name').textContent=me?.nickname||'Twój profil';
 if(promo)promo.hidden=!!me;
 const avatar=$('classic-avatar');avatar.replaceChildren();avatar.textContent=Array.from(me?.nickname||'g')[0].toUpperCase();
 if(me?.avatar?.startsWith('data:image/jpeg;base64,')&&me.avatar.length<=70000){const image=new Image();image.src=me.avatar;image.alt='';avatar.replaceChildren(image);}
 $('suspension-banner').hidden=!me?.suspended_until;
 window.dispatchEvent(new CustomEvent('genzie:account',{detail:me}));
}
async function refresh(){
 if(!token){paint(null);return;}
 const current=token;
 try{const data=await api('timeline',current,'0');if(current!==token)return;paint(data.me);if(!data.me){token='';localStorage.removeItem(key);}}
 catch(error){$('board-status').textContent=error.message;}
}
$('signin').onsubmit=async event=>{
 event.preventDefault();if(busy)return;busy=true;const button=event.submitter;button.disabled=true;
 try{const data=await api('login',$('pin').value.trim());token=data.session;localStorage.setItem(key,token);$('pin').value='';$('board-status').textContent='Zalogowano.';await refresh();}
 catch(error){$('board-status').textContent=error.message;}
 finally{busy=false;button.disabled=false;}
};
$('leave').onclick=async()=>{
 try{await api('logout',token);token='';localStorage.removeItem(key);paint(null);}
 catch(error){$('board-status').textContent=error.message;}
};
window.addEventListener('storage',event=>{if(event.key===key){token=event.newValue||'';refresh();}});
refresh();
})();