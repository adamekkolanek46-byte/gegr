(() => {
'use strict';
const $=id=>document.getElementById(id), key='genzie.board.session';
let token=localStorage.getItem(key)||'', me=null, offset=0, busy=false, loading=false, draft=null;
const cards=new Map();
const mode=$('feed').dataset.mode||'board';
const queryPost=new URLSearchParams(location.search).get('post');
const selectedPost=mode==='board'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(queryPost||'')?queryPost:null;
if(selectedPost){document.querySelector('.back-to-board').hidden=false;}

let refreshAgain=false;
const errors={bad_code:'Niepoprawny kod.',limited:'Za dużo prób. Spróbuj za 15 minut.',expired:'Zaloguj się ponownie.',suspended:'Konto jest zawieszone.',denied:'Brak uprawnień.',slow:'Odczekaj 3 sekundy przed kolejnym wpisem.',invalid:'Sprawdź wpisane dane.',not_found:'Ten wpis został usunięty.'};
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function status(s){$('board-status').textContent=s;}
function fail(e){status(e.name==='TimeoutError'?'Serwer odpowiada zbyt długo. Spróbuj ponownie.':e.message);}
async function api(op,credential=token,input_text='',request_id=null){
 const r=await fetch('https://hldahabandnjzgympxlf.supabase.co/rest/v1/rpc/genzie_board',{method:'POST',cache:'no-store',headers:{apikey:'sb_publishable_R7nCOfJydmt6Qw6pet9KMA_TE0KJo3I','Content-Type':'application/json'},body:JSON.stringify({op,credential,input_text,request_id}),signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('Nie udało się połączyć z tablicą.');
 const data=await r.json();
 if(data.error){
  if(data.error==='suspended'&&me){me.suspended_until=data.until;account();}
  if(data.error==='expired'&&credential===token){token='';me=null;localStorage.removeItem(key);account();}
  throw Error(errors[data.error]||'Spróbuj ponownie.');
 }
 return data;
}
const writable=()=>!!me&&!me.suspended_until;
function account(){
 $('login-box').hidden=!!me;$('account-bar').hidden=!me;$('identity').textContent=me?.nickname||'';
 $('compose').hidden=!me||mode!=='board'||!!selectedPost;
 for(const n of $('compose').querySelectorAll('textarea,button'))n.disabled=!writable();
 $('suspension-banner').hidden=!me?.suspended_until;
 if(me?.suspended_until)sessionStorage.setItem('genzie.until',me.suspended_until);else sessionStorage.removeItem('genzie.until');
 if($('profiles'))$('profiles').hidden=!writable();
 for(const c of cards.values())c.access();
}
function loginNeeded(){
 if(me?.suspended_until){status('Konto jest zawieszone. Sprawdź szczegóły w pasku u góry.');return false;}
 if(!me){$('login-box').open=true;$('login-box').scrollIntoView({block:'center'});$('pin').focus();status('Zaloguj się kodem, aby polubić wpis lub odpowiedzieć.');return false;}
 return true;
}
function date(value){return new Date(value).toLocaleString('pl-PL',{dateStyle:'medium',timeStyle:'short'});}
function card(post){
 const row=el('article','social-post'),head=el('div','post-head'),avatar=el('span','post-avatar',Array.from(post.nickname)[0]?.toUpperCase()||'?'),who=el('div');
 avatar.setAttribute('aria-hidden','true');
 const time=el('time','post-time',date(post.posted));time.dateTime=post.posted;who.append(el('strong','',post.nickname),time);head.append(avatar,who);
 const body=el('p','post-body',post.body),note=el('aside','admin-note'),noteText=el('p');
 note.append(el('strong','','Notatka administratora'),noteText);
 const counts=el('div','post-counts'),actions=el('div','post-actions'),like=el('button'),reply=el('button','','Odpowiedz');
 like.type=reply.type='button';reply.setAttribute('aria-expanded','false');
 const discussion=el('div','discussion'),list=el('div','reply-list'),older=el('button','older-replies','Pokaż starsze odpowiedzi'),form=el('form','reply-form'),label=el('label','','Twoja odpowiedź'),input=el('textarea'),submit=el('button','','Opublikuj odpowiedź'),hint=el('p','reply-hint'),login=el('button','reply-login','Zaloguj się, aby odpowiedzieć');
 hint.setAttribute('role','status');input.rows=2;input.maxLength=500;input.required=true;input.placeholder='Napisz odpowiedź…';label.append(input);form.append(label,submit);
 login.type=older.type='button';login.onclick=loginNeeded;discussion.hidden=true;older.hidden=true;
 discussion.append(list,older,form,login,hint);actions.append(like,reply);row.append(head,body,note,counts,actions,discussion);
 row.id='post-'+post.id;
 if(mode==='highlights'){
  const badge=el('div','highlight-badge',post.featured==='both'?'Najnowszy i najpopularniejszy':post.featured==='latest'?'Najnowszy wpis':'Najpopularniejszy wpis');
  row.prepend(badge);
  actions.hidden=true;discussion.hidden=true;
  const link=el('a','highlight-link','Otwórz dyskusję →');link.href='./tablica.html?post='+encodeURIComponent(post.id)+'#post-'+post.id;row.append(link);
 }
 let current=post,replyOffset=0,replyDraft=null,threadLoading=false,liking=false;const seen=new Set();
 async function thread(reset){
  if(threadLoading)return;threadLoading=true;older.disabled=true;hint.textContent='Wczytywanie odpowiedzi…';
  if(reset){replyOffset=0;seen.clear();list.replaceChildren();}
  try{
   const data=await api('thread','',String(replyOffset),post.id),fragment=document.createDocumentFragment();
   for(const r of data.replies){
    if(seen.has(r.id))continue;seen.add(r.id);
    const item=el('div','reply-item'),when=el('time','',date(r.posted));when.dateTime=r.posted;
    item.append(el('strong','',r.nickname),when,el('p','',r.body));fragment.append(item);
   }
   list.prepend(fragment);replyOffset+=data.replies.length;older.hidden=data.replies.length<50;
   hint.textContent=seen.size?'':'Jeszcze nie ma odpowiedzi.';
  }catch(e){hint.textContent=e.message;}finally{threadLoading=false;older.disabled=false;}
 }
 function access(){like.disabled=liking||!!me?.suspended_until;form.hidden=!writable();login.hidden=!!me;if(me?.suspended_until)hint.textContent='Możesz czytać odpowiedzi. Publikowanie jest wstrzymane.';}
 function update(p){current=p;if(mode==='highlights'){const badge=row.querySelector('.highlight-badge');if(badge)badge.textContent=p.featured==='both'?'Najnowszy i najpopularniejszy':p.featured==='latest'?'Najnowszy wpis':'Najpopularniejszy wpis';}body.textContent=p.body;note.hidden=!p.admin_note;noteText.textContent=p.admin_note||'';counts.textContent=p.like_count+' polubień · '+p.reply_count+' odpowiedzi';like.textContent=p.liked?'♥ Lubisz to':'♡ Lubię to';like.classList.toggle('liked',p.liked);like.setAttribute('aria-pressed',String(p.liked));access();}
 like.onclick=async()=>{if(liking||!loginNeeded())return;liking=true;access();try{await api(current.liked?'unlike':'like',token,'',post.id);await refresh();}catch(e){fail(e);}finally{liking=false;access();}};
 reply.onclick=()=>{discussion.hidden=!discussion.hidden;reply.setAttribute('aria-expanded',String(!discussion.hidden));if(!discussion.hidden){thread(true);if(writable())input.focus();}};
 older.onclick=()=>thread(false);
 form.onsubmit=async e=>{
  e.preventDefault();if(submit.disabled||!loginNeeded())return;const text=input.value.trim();if(!text)return;
  if(replyDraft?.body!==text)replyDraft={id:crypto.randomUUID(),body:text};submit.disabled=true;
  try{await api('reply',token,JSON.stringify({post_id:post.id,body:text}),replyDraft.id);input.value='';replyDraft=null;await thread(true);await refresh();hint.textContent='Odpowiedź opublikowana.';}
  catch(e){hint.textContent=e.message;}finally{submit.disabled=!writable();}
 };
 update(post);if(selectedPost===post.id){discussion.hidden=false;reply.setAttribute('aria-expanded','true');thread(true);}return {row,update,access};
}
async function refresh(){
 if(loading){refreshAgain=true;return;}if(busy)return;loading=true;const credential=token,page=offset;
 try{
  const [data,extra]=await Promise.all([
   api('timeline',credential,String(page)),
   mode==='highlights'?api('highlights',''):selectedPost?api('entry',credential,'',selectedPost):Promise.resolve(null)
  ]);
  if(credential!==token||page!==offset)return;
  if(extra)data.posts=extra.posts;
  me=data.me;if(token&&!me){token='';localStorage.removeItem(key);}account();
  if(mode==='profile')return;
  const ids=new Set(data.posts.map(p=>p.id));
  for(const [id,c] of cards)if(!ids.has(id)){c.row.remove();cards.delete(id);}
  for(const p of data.posts){let c=cards.get(p.id);if(!c){c=card(p);cards.set(p.id,c);$('feed').append(c.row);}else c.update(p);}
  data.posts.forEach((p,i)=>{const row=cards.get(p.id).row;if($('feed').children[i]!==row)$('feed').insertBefore(row,$('feed').children[i]||null);});
  $('feed-empty').hidden=!!data.posts.length;
  if(selectedPost&&!data.posts.length)$('feed-empty').textContent='Ten wpis został usunięty lub nie jest dostępny.';$('newer-posts').disabled=offset===0;$('older-posts').disabled=data.posts.length<6;$('feed-page').textContent='Strona '+(offset/6+1);
 }catch(e){fail(e);}finally{loading=false;if(refreshAgain){refreshAgain=false;refresh();}}
}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
$('signin').onsubmit=async e=>{
 e.preventDefault();if(busy)return;busy=true;
 const b=e.submitter,original=b.textContent;b.disabled=true;b.textContent='Chwila…';
 let dialog=null;
 try{
  const login=await api('login',$('pin').value.trim());
  token=login.session;
  localStorage.setItem(key,token);$('pin').value='';$('login-box').open=false;offset=0;
  dialog=el('dialog','login-progress welcome-progress');
  const title=el('h2','','Witaj, '+login.nickname+'!'),avatar=el('span','welcome-avatar',Array.from(login.nickname)[0]?.toUpperCase()||'G'),bar=el('span','welcome-bar');
  title.id='login-title';dialog.setAttribute('aria-labelledby',title.id);title.setAttribute('role','status');avatar.setAttribute('aria-hidden','true');bar.setAttribute('aria-hidden','true');
  dialog.append(avatar,title,bar);document.body.append(dialog);dialog.addEventListener('cancel',e=>e.preventDefault());dialog.showModal();
  await pause(2000);
  status('');
 }catch(e){fail(e);}finally{
  if(dialog){dialog.close();dialog.remove();}
  busy=false;b.disabled=false;b.textContent=original;
  await refresh();
 }
};
$('leave').onclick=async()=>{try{await api('logout');token='';me=null;localStorage.removeItem(key);account();status('Wylogowano.');await refresh();}catch(e){fail(e);}};
$('compose').onsubmit=async e=>{
 e.preventDefault();const b=e.submitter;if(b.disabled||!loginNeeded())return;const body=$('message').value.trim();if(!body)return;
 if(draft?.body!==body)draft={body,id:crypto.randomUUID()};b.disabled=true;
 try{await api('post',token,body,draft.id);$('message').value='';draft=null;offset=0;status('Opublikowano wpis.');await refresh();}catch(e){fail(e);}finally{b.disabled=!writable();}
};
$('newer-posts').onclick=()=>{if(loading)return;offset=Math.max(0,offset-6);refresh();};
$('older-posts').onclick=()=>{if(loading)return;offset+=6;refresh();};
if($('profiles')){
 async function profiles(){
  if(!writable())return;
  try{const data=await api('profiles'),colors={granat:'#283c66',las:'#385c49',wino:'#8c3e4d','śliwka':'#675481'};
   $('directory').replaceChildren(...data.profiles.map(p=>{const c=el('article','profile');c.style.setProperty('--accent',colors[p.color]||colors.granat);c.append(el('b','',Array.from(p.nick)[0].toUpperCase()),el('strong','',p.nick),el('p','',p.bio));if(p.id===data.me){$('color').value=p.color;$('bio').value=p.bio;}return c;}));
  }catch(e){fail(e);}
 }
 $('profiles').addEventListener('toggle',()=>{if($('profiles').open)profiles();});
 $('edit').onsubmit=async e=>{e.preventDefault();if(!writable())return;const b=e.submitter;b.disabled=true;try{await api('edit_profile',token,$('color').value+'|'+$('bio').value.trim());status('Zapisano profil.');await profiles();}catch(e){fail(e);}finally{b.disabled=false;}};
}
window.addEventListener('storage',e=>{if(e.key===key){token=e.newValue||'';me=null;account();refresh();}});
document.querySelector('.feed-pages').hidden=mode!=='board'||!!selectedPost;
if(mode==='profile')$('feed-empty').hidden=true;
account();refresh();setInterval(()=>{if(!document.hidden)refresh();},15000);
})();