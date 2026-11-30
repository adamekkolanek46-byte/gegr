(() => {
'use strict';
const $=id=>document.getElementById(id), key='genzie.board.session';
let token=localStorage.getItem(key)||'', me=null, offset=0, busy=false, loading=false, draft=null;
const cards=new Map();
const classic=document.body.classList.contains('classic');
const mode=$('feed').dataset.mode||'board';
const searchField=$('post-search');
const searchQuery=mode==='board'&&searchField?(new URLSearchParams(location.search).get('q')||'').trim().slice(0,80):'';
if(searchQuery)searchField.value=searchQuery;
async function searchPosts(credential,start_at){
 const response=await fetch('https://hldahabandnjzgympxlf.supabase.co/rest/v1/rpc/genzie_search_posts',{method:'POST',cache:'no-store',headers:{apikey:'sb_publishable_R7nCOfJydmt6Qw6pet9KMA_TE0KJo3I','Content-Type':'application/json'},body:JSON.stringify({credential,search_text:searchQuery,start_at}),signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error('Nie udało się wyszukać postów.');
 return response.json();
}
const queryPost=new URLSearchParams(location.search).get('post');
const selectedPost=mode==='board'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(queryPost||'')?queryPost:null;
if(selectedPost){document.querySelector('.back-to-board').hidden=false;}

let refreshAgain=false;
const errors={invalid_image:'Wybierz poprawny obraz JPG, PNG lub WebP.',bad_code:'Niepoprawny kod.',limited:'Za dużo prób. Spróbuj za 15 minut.',expired:'Zaloguj się ponownie.',suspended:'Konto jest zawieszone.',denied:'Brak uprawnień.',slow:'Odczekaj 3 sekundy przed kolejnym wpisem.',invalid:'Sprawdź wpisane dane.',not_found:'Ten wpis został usunięty.'};
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function paintAvatar(target,src,name){
 if(!target)return;
 if(target.dataset.photo===(src||'')&&target.dataset.person===(name||''))return;
 target.dataset.photo=src||'';target.dataset.person=name||'';target.replaceChildren();
 if(src&&src.startsWith('data:image/jpeg;base64,')&&src.length<=70000){
  const image=el('img');image.src=src;image.alt='';image.width=192;image.height=192;
  image.onerror=()=>{target.textContent=Array.from(name||'?')[0].toUpperCase();};target.append(image);
 }else target.textContent=Array.from(name||'?')[0].toUpperCase();
}
function status(s){$('board-status').textContent=s;}
function fail(e){status(e.name==='TimeoutError'?'Serwer odpowiada zbyt długo. Spróbuj ponownie.':e.message);}
async function api(op,credential=token,input_text='',request_id=null){
 const endpoint=classic&&['timeline','entry','photo_post'].includes(op)?'genzie_social':'genzie_board';
 const r=await fetch('https://hldahabandnjzgympxlf.supabase.co/rest/v1/rpc/'+endpoint,{method:'POST',cache:'no-store',headers:{apikey:'sb_publishable_R7nCOfJydmt6Qw6pet9KMA_TE0KJo3I','Content-Type':'application/json'},body:JSON.stringify({op,credential,input_text,request_id}),signal:AbortSignal.timeout(20000)});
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
 if($('board-admin-tools'))$('board-admin-tools').hidden=!me?.admin||!!me.suspended_until;
 $('compose').hidden=!me||mode!=='board'||!!selectedPost;
 if($('avatar-form'))$('avatar-form').hidden=!writable();
 if($('avatar-current'))paintAvatar($('avatar-current'),me?.avatar,me?.nickname);
 if($('classic-name'))$('classic-name').textContent=me?.nickname||'Twój profil';
 if($('classic-avatar'))paintAvatar($('classic-avatar'),me?.avatar,me?.nickname||'G');
 for(const n of $('compose').querySelectorAll('textarea,input,button'))n.disabled=!writable();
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
 const counts=el('div','post-counts'),actions=el('div','post-actions'),like=el('button'),reply=el('button','','Skomentuj');
 const moderate=el('button','','Usuń wpis');
 moderate.type='button';moderate.hidden=true;
 moderate.onclick=async()=>{
  if(!me?.admin||me.suspended_until||!confirm('Usunąć wpis razem z komentarzami i polubieniami?'))return;
  moderate.disabled=true;
  try{await api('remove_post',token,'',post.id);status('Wpis usunięty.');await refresh();}
  catch(error){fail(error);}
  finally{moderate.disabled=false;}
 };
 like.type=reply.type='button';reply.setAttribute('aria-expanded','false');
 const discussion=el('div','discussion'),list=el('div','reply-list'),older=el('button','older-replies','Pokaż starsze odpowiedzi'),form=el('form','reply-form'),label=el('label','','Twój komentarz'),input=el('textarea'),submit=el('button','','Opublikuj odpowiedź'),hint=el('p','reply-hint'),login=el('button','reply-login','Zaloguj się, aby odpowiedzieć');
 hint.setAttribute('role','status');input.rows=2;input.maxLength=500;input.required=true;input.placeholder='Napisz komentarz…';input.rows=classic?1:2;label.append(input);form.append(label,submit);
 login.type=older.type='button';login.onclick=loginNeeded;discussion.hidden=true;older.hidden=true;
 discussion.append(older,list,form,login,hint);actions.append(like,reply,moderate);const picture=el('img','genzie-post-photo');
 picture.alt='Zdjęcie dodane do wpisu';picture.loading='lazy';picture.style.maxWidth='100%';
 row.append(head,body,picture,note,actions,counts,discussion);
 row.id='post-'+post.id;
 if(mode==='highlights'){
  const badge=el('div','highlight-badge',post.featured==='both'?'Najnowszy i najpopularniejszy':post.featured==='latest'?'Najnowszy wpis':'Najpopularniejszy wpis');
  row.prepend(badge);
  actions.hidden=true;discussion.hidden=true;
  const link=el('a','highlight-link','Otwórz dyskusję →');link.href='./tablica.html?post='+encodeURIComponent(post.id)+'#post-'+post.id;row.append(link);
 }
 let current=post,replyOffset=0,replyDraft=null,threadLoading=false,threadAgain=false,liking=false,expanded=false;
 let replies=new Map();
 function renderReplies(){
  const ordered=[...replies.values()].sort((a,b)=>a.posted.localeCompare(b.posted)||a.id.localeCompare(b.id));
  const shown=classic&&!expanded?ordered.slice(-3):ordered;
  const fragment=document.createDocumentFragment();
  for(const r of shown){
   const item=el('div','reply-item'),avatar=el('span','reply-avatar'),copy=el('div','reply-copy'),when=el('time','',date(r.posted));
   when.dateTime=r.posted;paintAvatar(avatar,r.avatar,r.nickname);
   copy.append(el('strong','',r.nickname),el('p','',r.body),when);item.append(avatar,copy);fragment.append(item);
  }
  list.replaceChildren(fragment);
  older.hidden=(!classic||expanded||ordered.length<=3)&&replyOffset>=Number(current.reply_count);
  older.textContent=classic&&!expanded?'Zobacz wcześniejsze komentarze ('+Math.max(0,Number(current.reply_count)-shown.length)+')':'Wczytaj starsze komentarze';
  hint.textContent=shown.length?'':(writable()?'Napisz pierwszy komentarz.':'');
 }
 async function thread(reset){
  if(threadLoading){if(reset)threadAgain=true;return;}
  threadLoading=true;older.disabled=true;
  const page=reset?0:replyOffset;
  try{
   const data=await api('thread',token,String(page),post.id);
   if(reset)replies=new Map();
   for(const r of data.replies)replies.set(r.id,r);
   replyOffset=page+data.replies.length;
   renderReplies();
  }catch(e){hint.textContent=e.message;}
  finally{threadLoading=false;older.disabled=false;if(threadAgain){threadAgain=false;thread(true);}}
 }
 function access(){moderate.hidden=!$('board-admin-tools')||!me?.admin||!!me.suspended_until;like.disabled=liking||!!me?.suspended_until;form.hidden=!writable();login.hidden=!!me;if(me?.suspended_until)hint.textContent='Możesz czytać odpowiedzi. Publikowanie jest wstrzymane.';}
 function update(p){const changed=Number(current.reply_count)!==Number(p.reply_count);current=p;paintAvatar(avatar,p.avatar,p.nickname);if(mode==='highlights'){const badge=row.querySelector('.highlight-badge');if(badge)badge.textContent=p.featured==='both'?'Najnowszy i najpopularniejszy':p.featured==='latest'?'Najnowszy wpis':'Najpopularniejszy wpis';}body.textContent=p.body;picture.hidden=!p.photo;if(p.photo&&picture.getAttribute('src')!==p.photo)picture.src=p.photo;note.hidden=!p.admin_note;noteText.textContent=p.admin_note||'';counts.textContent=p.like_count+' polubień · '+p.reply_count+' odpowiedzi';like.textContent=p.liked?'Lubisz to':'Lubię to';like.classList.toggle('liked',p.liked);like.setAttribute('aria-pressed',String(p.liked));access();if(changed&&!discussion.hidden)thread(true);}
 like.onclick=async()=>{if(liking||!loginNeeded())return;liking=true;access();try{await api(current.liked?'unlike':'like',token,'',post.id);await refresh();}catch(e){fail(e);}finally{liking=false;access();}};
 reply.onclick=()=>{if(classic){discussion.hidden=false;reply.setAttribute('aria-expanded','true');if(writable())input.focus();else loginNeeded();}else{discussion.hidden=!discussion.hidden;reply.setAttribute('aria-expanded',String(!discussion.hidden));if(!discussion.hidden){thread(true);if(writable())input.focus();}}};
 older.onclick=()=>{if(classic&&!expanded){expanded=true;renderReplies();}else thread(false);};
 form.onsubmit=async e=>{
  e.preventDefault();if(submit.disabled||!loginNeeded())return;const text=input.value.trim();if(!text)return;
  if(replyDraft?.body!==text)replyDraft={id:crypto.randomUUID(),body:text};submit.disabled=true;
  try{await api('reply',token,JSON.stringify({post_id:post.id,body:text}),replyDraft.id);input.value='';replyDraft=null;await thread(true);await refresh();hint.textContent='Odpowiedź opublikowana.';}
  catch(e){hint.textContent=e.message;}finally{submit.disabled=!writable();}
 };
 update(post);if((classic&&mode==='board')||selectedPost===post.id){discussion.hidden=false;reply.setAttribute('aria-expanded','true');thread(true);}return {row,update,access};
}
async function refresh(){
 if(loading){refreshAgain=true;return;}if(busy)return;loading=true;const credential=token,page=offset;
 try{
  const [data,extra]=await Promise.all([
   api('timeline',credential,String(searchQuery?0:page)),
   mode==='highlights'?api('highlights',''):selectedPost?api('entry',credential,'',selectedPost):searchQuery?searchPosts(credential,page):Promise.resolve(null)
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
  if(searchQuery&&!selectedPost)$('feed-empty').textContent='Brak postów pasujących do wyszukiwania.';
  if(selectedPost&&!data.posts.length)$('feed-empty').textContent='Ten wpis został usunięty lub nie jest dostępny.';$('newer-posts').disabled=offset===0;$('older-posts').disabled=data.posts.length<6;$('feed-page').textContent=(searchQuery&&!selectedPost?'Wyniki · strona ':'Strona ')+(offset/6+1);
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
 e.preventDefault();const b=e.submitter;if(b.disabled||!loginNeeded())return;const body=$('message').value.trim(),file=$('post-photo')?.files[0],credential=token;
 if(!body&&!file){status('Wpisz tekst lub dodaj zdjęcie.');return;}
 if(draft?.body!==body||draft?.file!==file||draft?.credential!==credential)draft={body,file,credential,id:crypto.randomUUID()};
 b.disabled=true;
 try{
  const photo=file?(draft.photo ||= await window.GenziePhoto(file)):null;
  if(credential!==token)return;
  await api(photo?'photo_post':'post',credential,photo?JSON.stringify({body,photo}):body,draft.id);
  if($('post-photo')?.files[0]===file&&file)$('post-photo').value='';
  if($('message').value.trim()===body)$('message').value='';draft=null;offset=0;status('Opublikowano wpis.');await refresh();}catch(e){fail(e);}finally{b.disabled=!writable();}
};
$('newer-posts').onclick=()=>{if(loading)return;offset=Math.max(0,offset-6);refresh();};
$('older-posts').onclick=()=>{if(loading)return;offset+=6;refresh();};
if($('profiles')){
 async function profiles(){
  if(!writable())return;
  try{const data=await api('profiles'),colors={granat:'#283c66',las:'#385c49',wino:'#8c3e4d','śliwka':'#675481'};
   $('directory').replaceChildren(...data.profiles.map(p=>{const c=el('article','profile');c.style.setProperty('--accent',colors[p.color]||colors.granat);const photo=el('b','profile-avatar');paintAvatar(photo,p.avatar,p.nick);c.append(photo,el('strong','',p.nick),el('p','',p.bio));if(p.id===data.me&&$('edit')){$('color').value=p.color;$('bio').value=p.bio;}return c;}));
  }catch(e){fail(e);}
 }
 $('profiles').addEventListener('toggle',()=>{if($('profiles').open)profiles();});
 if($('edit'))$('edit').onsubmit=async e=>{e.preventDefault();if(!writable())return;const b=e.submitter;b.disabled=true;try{await api('edit_profile',token,$('color').value+'|'+$('bio').value.trim());status('Zapisano profil.');await profiles();}catch(e){fail(e);}finally{b.disabled=false;}};
}

if($('avatar-form')){
 let pending='',owner='',selection=0;
 const file=$('avatar-file'),save=$('avatar-save'),preview=$('avatar-preview'),hint=$('avatar-status'),remove=$('avatar-remove');
 file.onchange=async()=>{
  const version=++selection;pending='';save.disabled=true;preview.hidden=true;
  const chosen=file.files[0];if(!chosen)return;
  if(!writable()){hint.textContent='Zaloguj się, aby zmienić zdjęcie.';return;}
  if(!['image/jpeg','image/png','image/webp'].includes(chosen.type)){hint.textContent='Wybierz JPG, PNG lub WebP.';return;}
  if(chosen.size>10*1024*1024){hint.textContent='Plik może mieć maksymalnie 10 MB.';return;}
  hint.textContent='Przygotowuję podgląd…';owner=me.id;
  const url=URL.createObjectURL(chosen),image=new Image();
  try{
   image.src=url;await image.decode();if(version!==selection)return;
   const size=Math.min(image.naturalWidth,image.naturalHeight);
   if(!size)throw Error('Nie można odczytać obrazu.');
   const canvas=document.createElement('canvas');canvas.width=192;canvas.height=192;
   const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,192,192);
   ctx.drawImage(image,(image.naturalWidth-size)/2,(image.naturalHeight-size)/2,size,size,0,0,192,192);
   pending=canvas.toDataURL('image/jpeg',.82);
   if(pending.length>66000)pending=canvas.toDataURL('image/jpeg',.6);
   if(pending.length>66000)throw Error('Zbyt duży obraz.');
   preview.src=pending;preview.hidden=false;save.disabled=false;
   hint.textContent='Podgląd gotowy. Zapisz, aby ustawić zdjęcie profilowe.';
  }catch(e){if(version===selection){pending='';hint.textContent='Nie udało się odczytać zdjęcia. Wybierz inny plik.';}}
  finally{URL.revokeObjectURL(url);}
 };
 $('avatar-form').onsubmit=async e=>{
  e.preventDefault();if(!pending||save.disabled||!writable())return;
  if(owner!==me.id){pending='';hint.textContent='Wybierz zdjęcie ponownie dla tego konta.';return;}
  const credential=token;save.disabled=true;remove.disabled=true;file.disabled=true;
  try{
   await api('set_avatar',credential,pending);if(token!==credential)return;
   me.avatar=pending;account();hint.textContent='Zdjęcie profilowe zapisane.';pending='';preview.hidden=true;file.value='';
   await refresh();if($('profiles')?.open){$('profiles').open=false;$('profiles').open=true;}
  }catch(e){hint.textContent=e.message;}finally{save.disabled=!pending;remove.disabled=false;file.disabled=false;}
 };
 remove.onclick=async()=>{
  if(!writable()||remove.disabled)return;
  const credential=token;remove.disabled=true;
  try{await api('set_avatar',credential,'');if(token!==credential)return;me.avatar='';pending='';selection++;file.value='';preview.hidden=true;save.disabled=true;account();hint.textContent='Zdjęcie usunięte.';await refresh();if($('profiles')?.open){$('profiles').open=false;$('profiles').open=true;}}
  catch(e){hint.textContent=e.message;}finally{remove.disabled=false;}
 };
}

window.addEventListener('storage',e=>{if(e.key===key){token=e.newValue||'';me=null;account();refresh();}});
document.querySelector('.feed-pages').hidden=mode!=='board'||!!selectedPost;
if(mode==='profile')$('feed-empty').hidden=true;
account();refresh();setInterval(()=>{if(!document.hidden)refresh();},15000);
})();