(() => {
'use strict';
const $ = id => document.getElementById(id);
const token = () => localStorage.getItem('genzie.board.session') || '';
const report = message => { $('gallery-feedback').textContent = message; };
let account, version = 0, halloween, pending = false;
const form = $('new-album');
const friendSearch = $('friend-search');
const friendResult = $('friend-search-result');
const normalizeNick = value => value.trim().toLocaleLowerCase('pl').normalize('NFD')
 .replace(/\p{M}/gu, '').replace(/ł/g, 'l');
function filterFriends() {
 const query = normalizeNick(friendSearch.value);
 let matches = 0;
 for (const row of $('friend-list').children) {
  row.hidden = query ? !row.dataset.nick.includes(query) : row.dataset.state === 'none';
  if (!row.hidden) matches++;
 }
 friendResult.textContent = matches ? '' : query
  ? 'Nie znaleziono osoby o takim pseudonimie.'
  : 'Wpisz pseudonim, aby znaleźć i zaprosić znajomego.';
}
friendSearch.addEventListener('input', filterFriends);
const photoCount = $('album-photo-count');
form.elements.photos.addEventListener('change', event => {
 const count = event.target.files.length;
 photoCount.textContent = count ? 'Wybrane zdjęcia: '+count+' z 8' : '';
});
form.addEventListener('reset', () => { photoCount.textContent = ''; });
const button = (label, action) => {
 const item = document.createElement('button');
 item.type = 'button';
 item.textContent = label;
 item.onclick = async () => {
  item.disabled = true;
  try { await action(); } catch (error) { report(error.message); }
  finally { item.disabled = false; }
 };
 return item;
};
const call = (op,input='',id=null) => window.GenzieAPI(op,token(),input,id);
function loadScript(src) {
 return new Promise((resolve,reject) => {
  const script = document.createElement('script');
  script.src = src;
  script.onload = resolve;
  script.onerror = () => { script.remove(); reject(Error('Nie można wczytać albumu Halloween.')); };
  document.head.append(script);
 });
}
const albumList = $('member-albums');
const albumView = $('member-album-view');
const viewer = $('member-photo-viewer');
const stage = $('member-photo-stage');
let openAlbum = null, currentPhoto = 0;
function closeAlbum() {
 viewer.close();
 openAlbum = null;
 stage.replaceChildren();
 albumView.replaceChildren();
 albumView.hidden = true;
 albumList.hidden = false;
}
function showPhoto(index) {
 if (!openAlbum || index < 0 || index >= openAlbum.photos.length) return;
 currentPhoto = index;
 const image = new Image();
 image.src = openAlbum.photos[index];
 image.alt = openAlbum.title+' — zdjęcie '+(index+1);
 stage.replaceChildren(image);
 $('member-photo-title').textContent = openAlbum.title;
 $('member-photo-position').textContent = (index+1)+' z '+openAlbum.photos.length;
 $('member-photo-prev').disabled = index===0;
 $('member-photo-next').disabled = index===openAlbum.photos.length-1;
 if (!viewer.open) viewer.showModal();
}
function showAlbum(album, opener) {
 openAlbum = album;
 const back = button('← Wszystkie albumy',() => { closeAlbum(); opener.focus(); });
 const title = document.createElement('h3');
 title.textContent = album.title;
 const grid = document.createElement('div');
 grid.className = 'gallery-grid';
 album.photos.forEach((photo,index) => {
  const tile = button('',() => showPhoto(index));
  tile.className = 'gallery-photo member-thumb';
  tile.setAttribute('aria-label','Powiększ zdjęcie '+(index+1));
  const image = new Image();
  image.src = photo;
  image.alt = '';
  image.loading = 'lazy';
  tile.append(image);
  grid.append(tile);
 });
 albumView.replaceChildren(back,title,grid);
 albumList.hidden = true;
 albumView.hidden = false;
 back.focus();
}
$('member-photo-prev').onclick = () => showPhoto(currentPhoto-1);
$('member-photo-next').onclick = () => showPhoto(currentPhoto+1);
viewer.addEventListener('close',() => { if (!viewer.open) stage.replaceChildren(); });
viewer.addEventListener('keydown',event => {
 if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
 event.preventDefault();
 showPhoto(currentPhoto+(event.key==='ArrowLeft'?-1:1));
});
async function refresh() {
 const stamp = ++version;
 closeAlbum();
 const [albums,friends] = await Promise.all([call('albums'),call('friends')]);
 if (stamp !== version || albums.me !== account?.id) return;
 const canEdit = !account.suspended_until;
 $('member-albums').replaceChildren(...albums.albums.map(album => {
  const row = document.createElement('article');
  row.className = 'member-album-card';
  const open = button(album.title,async () => {
   const response = await call('album_open','',album.id);
   if (version !== stamp) return;
   const opened = response.albums[0];
   if (!opened) throw Error('Ten album nie jest już dostępny.');
   showAlbum(opened,open);
  });
  open.className = 'member-album-open';
  const icon = document.createElement('span');
  icon.setAttribute('aria-hidden','true');
  icon.className = 'member-album-icon';
  icon.textContent = '▧';
  open.prepend(icon);
  const meta = document.createElement('small');
  meta.textContent = album.owner+' · '+album.count+' zdj. · '+(album.friendsOnly?'tylko znajomi':'zalogowani');
  row.append(open,meta);
  if (album.mine && canEdit) row.append(
   button(album.friendsOnly?'Udostępnij zalogowanym':'Ustaw: tylko znajomi',async () => {
    await call('album_visibility',album.friendsOnly?'members':'friends',album.id);
    await refresh();
   }),
   button('Usuń album',async () => {
    if (confirm('Usunąć album „'+album.title+'” wraz ze zdjęciami?')) {
     await call('album_delete','',album.id);
     await refresh();
    }
   })
  );
  return row;
 }));
 if (!albums.albums.length) albumList.textContent = 'Brak albumów użytkowników.';
 $('friend-list').replaceChildren(...friends.people.map(person => {
  const row = document.createElement('li');
  row.dataset.nick = normalizeNick(person.nick);
  row.dataset.state = person.state;
  const labels = {none:'',sent:' — zaproszenie wysłane',received:' — zaprasza Cię',friend:' — znajomy'};
  row.textContent = person.nick+labels[person.state]+' ';
  const action = (op,label) => button(label,async () => {
   await call(op,'',person.id);
   await refresh();
  });
  if (canEdit) {
   if (person.state==='none') row.append(action('friend_request','Zaproś'));
   if (person.state==='received') row.append(action('friend_accept','Akceptuj'),action('friend_remove','Odrzuć'));
   if (person.state==='sent') row.append(action('friend_remove','Cofnij zaproszenie'));
   if (person.state==='friend') row.append(action('friend_remove','Usuń ze znajomych'));
  }
  return row;
 }));
 filterFriends();
}
form.onsubmit = async event => {
 event.preventDefault();
 if (pending || !account || account.suspended_until) return;
 const credential = token();
 const files = [...form.elements.photos.files];
 if (files.length < 1 || files.length > 8) { report('Wybierz od 1 do 8 zdjęć.'); return; }
 pending = true;
 const submit = event.submitter;
 submit.disabled = true;
 const title = form.elements.title.value.trim();
 const friendsOnly = form.elements.visibility.value==='friends';
 try {
  report('Przygotowuję zdjęcia…');
  const photos = [];
  for (const file of files) photos.push(await window.GenziePhoto(file));
  if (credential!==token()) return;
  await call('album_create',JSON.stringify({title,friendsOnly,photos}),crypto.randomUUID());
  if (credential!==token()) return;
  form.reset();
  await refresh();
  report('Album utworzony.');
 } catch (error) { report(error.message); }
 finally { pending=false; submit.disabled=false; }
};
function openFriendsFromLink() {
 if (location.hash!=='#friend-panel' || !account) return;
 const panel = $('friend-panel');
 panel.open = true;
 panel.scrollIntoView({block:'start'});
 friendSearch.focus({preventScroll:true});
}
window.addEventListener('hashchange',openFriendsFromLink);
window.addEventListener('genzie:account',event => {
 account = event.detail;
 version++;
 $('gallery-members').hidden = !account;
 $('gallery-locked').hidden = !!account;
 form.hidden = !account || !!account.suspended_until;
 closeAlbum();
 $('member-albums').replaceChildren();
 $('friend-list').replaceChildren();
 report('');
 if (!account) {
  friendSearch.value = '';
  friendResult.textContent = '';
  $('photo-viewer').close();
  form.reset();
  return;
 }
 openFriendsFromLink();
 for (const image of document.querySelectorAll('img[data-src]')) image.src = image.dataset.src;
 halloween ||= loadScript('/halloween/media.js').then(() => loadScript('/genzie/gallery.js?v=12')).catch(error => {
  halloween = null;
  report(error.message);
 });
 refresh().catch(error => report(error.message));
});
})();
