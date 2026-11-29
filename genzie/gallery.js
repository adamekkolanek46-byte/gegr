(() => {
'use strict';
const $=id=>document.getElementById(id);
const media=[...(window.GENZIE_MEDIA||[])].map(item=>({...item,src:'/'+item.src.replace(/^\//,''),thumbnail:'/'+item.thumbnail.replace(/^\//,'')})).sort((a,b)=>b.takenAt.localeCompare(a.takenAt));
let visible=media,index=0,opener=null;
const dialog=$('photo-viewer'),container=$('viewer-media');
const photos=media.filter(item=>item.type==='photo').length,videos=media.length-photos;
$('album-total').textContent=photos+' zdjęć · '+videos+' filmów';
function stopMedia(){const video=container.querySelector('video');if(video){video.pause();video.removeAttribute('src');video.load();}container.replaceChildren();}
function show(next){
 if(!visible.length)return;
 index=Math.max(0,Math.min(next,visible.length-1));const item=visible[index];
 stopMedia();$('viewer-error').textContent='';
 const content=document.createElement(item.type==='video'?'video':'img');
 content.src=item.src;
 if(item.type==='video'){content.controls=true;content.playsInline=true;content.preload='metadata';content.poster=item.thumbnail;}else content.alt=item.title;
 content.onerror=()=>{$('viewer-error').textContent='Nie można wczytać pliku. Spróbuj pobrać oryginał.';};
 container.append(content);
 $('viewer-caption').textContent=item.title;$('viewer-position').textContent=(index+1)+' z '+visible.length;
 $('viewer-download').href=item.src;$('viewer-prev').disabled=index===0;$('viewer-next').disabled=index===visible.length-1;
}
function render(filter){
 visible=media.filter(item=>filter==='all'||item.type===filter);
 $('gallery-count').textContent=visible.length+' materiałów · od najnowszych';$('gallery-empty').hidden=visible.length>0;
 const fragment=document.createDocumentFragment();
 visible.forEach((item,i)=>{
  const button=document.createElement('button');button.type='button';button.className='gallery-photo';button.setAttribute('aria-label','Otwórz: '+item.title);
  const frame=document.createElement('span');frame.className='photo-thumb';const image=new Image();image.src=item.thumbnail;image.alt='';image.loading='lazy';image.width=180;image.height=150;frame.append(image);
  if(item.type==='video'){const mark=document.createElement('span');mark.className='video-mark';mark.textContent='▶ Film';frame.append(mark);}
  const title=document.createElement('span');title.textContent=item.title;button.append(frame,title);
  button.onclick=()=>{opener=button;show(i);dialog.showModal();document.body.style.overflow='hidden';$('viewer-close').focus();};
  fragment.append(button);
 });
 $('gallery-grid').replaceChildren(fragment);
}
document.querySelectorAll('[data-filter]').forEach(button=>button.onclick=()=>{
 document.querySelectorAll('[data-filter]').forEach(other=>other.setAttribute('aria-pressed',String(other===button)));
 render(button.dataset.filter);
});
$('viewer-close').onclick=()=>dialog.close();
$('viewer-album').onclick=()=>dialog.close();
$('viewer-prev').onclick=()=>show(index-1);$('viewer-next').onclick=()=>show(index+1);
dialog.addEventListener('close',()=>{stopMedia();document.body.style.overflow='';opener?.focus();});
dialog.addEventListener('keydown',event=>{if(event.target.closest('video'))return;if(event.key==='ArrowLeft'){event.preventDefault();show(index-1);}if(event.key==='ArrowRight'){event.preventDefault();show(index+1);}});
render('all');
})();