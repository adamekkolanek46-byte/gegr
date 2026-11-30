(() => {
'use strict';
const $ = id => document.getElementById(id);
const token = () => localStorage.getItem('genzie.board.session') || '';
const report = message => { $('gallery-feedback').textContent = message; };
let account, version = 0, halloween, pending = false;
const form = $('new-album');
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
const halloweenCard = $('halloween-card');
let halloweenVisible = false;
const albumDate = value => new Intl.DateTimeFormat('pl-PL',{dateStyle:'long',timeZone:'Europe/Warsaw'}).format(new Date(value));
async function loadHalloween(credential) {
 const settings = await call('halloween_get');
 if (credential!==token() || !account) return;
 halloweenVisible = settings.visible || settings.admin;
 halloweenCard.hidden = !halloweenVisible || albumList.hidden;
 $('halloween-settings').hidden = !settings.admin;
 if (!halloweenVisible) return;
 document.querySelectorAll('[data-halloween-title]').forEach(node => {node.textContent=settings.title;});
 document.querySelectorAll('[data-halloween-date]').forEach(node => {node.textContent=albumDate(settings.date);});
 halloweenCover.querySelector('img').src='/halloween/miniatury/zdjecie-'+settings.cover+'.jpg';
 halloween ||= loadScript('/halloween/media.js').then(() => loadScript('/genzie/gallery.js?v=12')).catch(error => {
  halloween = null;
  report(error.message);
 });
}
const halloweenCover = $('halloween-cover');
const halloweenAlbum = $('halloween');
function hideHalloween() {
 halloweenAlbum.hidden = true;
 halloweenCard.hidden = !halloweenVisible;
 halloweenCover.setAttribute('aria-expanded','false');
}
halloweenCover.onclick = event => {
 event.preventDefault();
 closeAlbum();
 albumList.hidden = true;
 halloweenCard.hidden = true;
 halloweenCover.setAttribute('aria-expanded','true');
 halloweenAlbum.hidden = false;
 $('halloween-back').focus();
};
$('halloween-back').onclick = () => {
 closeAlbum();
 halloweenCover.focus();
};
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
 hideHalloween();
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
 halloweenCard.hidden = true;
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
 const albums = await call('albums');
 if (stamp !== version || albums.me !== account?.id) return;
 const canEdit = !account.suspended_until;
 $('member-albums').replaceChildren(...albums.albums.map(album => {
  const row = document.createElement('article');
  row.className = 'member-album-card';
  const open = document.createElement('a');
  open.className = 'album-cover';
  open.href = '#member-album-view';
  open.setAttribute('aria-controls','member-album-view');
  let opening = false;
  open.onclick = async event => {
   event.preventDefault();
   if (opening) return;
   opening = true;
   try {
    const response = await call('album_open','',album.id);
    if (version !== stamp) return;
    const opened = response.albums[0];
    if (!opened) throw Error('Ten album nie jest już dostępny.');
    showAlbum(opened,open);
   } catch (error) { report(error.message); }
   finally { opening = false; }
  };
  const frame = document.createElement('span');
  frame.className = 'album-stack';
  if (album.cover) {
   const cover = new Image();
   cover.src = album.cover;
   cover.alt = '';
   cover.loading = 'lazy';
   frame.append(cover);
  } else {
   const placeholder = document.createElement('span');
   placeholder.className = 'member-cover-placeholder';
   placeholder.setAttribute('aria-hidden','true');
   placeholder.textContent = '▧';
   frame.append(placeholder);
  }
  const details = document.createElement('span');
  const title = document.createElement('strong');
  const author = document.createElement('small');
  const meta = document.createElement('small');
  title.textContent = album.title;
  author.textContent = album.createdAt ? albumDate(album.createdAt)+' · '+album.owner : album.owner;
  meta.textContent = album.count+' '+(album.count===1?'zdjęcie':album.count<=4?'zdjęcia':'zdjęć');
  details.append(title,author,meta);
  open.replaceChildren(frame,details);
  row.append(open);
  if (album.mine && canEdit) {
   const settings = document.createElement('details');
   settings.className = 'album-settings';
   const gear = document.createElement('summary');
   gear.setAttribute('aria-label','Ustawienia albumu '+album.title);
   gear.title = 'Ustawienia albumu';
   gear.textContent = '⚙';
   const panel = document.createElement('div');
   panel.className = 'album-settings-panel';
   const visibility = document.createElement('small');
   visibility.textContent = album.friendsOnly?'Tylko znajomi':'Wszyscy zalogowani';
   panel.append(visibility,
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
   settings.append(gear,panel);
   row.append(settings);
  }
  return row;
 }));
 if (!albums.albums.length) albumList.textContent = 'Brak albumów użytkowników.';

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
window.addEventListener('genzie:account',event => {
 account = event.detail;
 halloweenVisible = false;
 version++;
 $('gallery-members').hidden = !account;
 $('gallery-locked').hidden = !!account;
 form.hidden = !account || !!account.suspended_until;
 closeAlbum();
 $('member-albums').replaceChildren();
 report('');
 if (!account) {
  $('photo-viewer').close();
  form.reset();
  return;
 }
 loadHalloween(token()).catch(error => report(error.message));
 refresh().catch(error => report(error.message));
});
})();
