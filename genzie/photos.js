window.GenziePhoto = async file => {
 if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 16*1024*1024) {
  throw Error('Wybierz JPG, PNG lub WebP o rozmiarze do 16 MB.');
 }
 const image = await createImageBitmap(file).catch(() => { throw Error('Nie można otworzyć zdjęcia.'); });
 try {
  const canvas = document.createElement('canvas');
  for (const size of [1200,900,640,400]) {
   const scale = Math.min(1,size/Math.max(image.width,image.height));
   canvas.width = Math.max(1,Math.round(image.width*scale));
   canvas.height = Math.max(1,Math.round(image.height*scale));
   const ctx = canvas.getContext('2d',{alpha:false});
   ctx.fillStyle = 'white';
   ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const result = canvas.toDataURL('image/jpeg',0.8);
   if (result.length <= 300000) return result;
  }
  throw Error('Zdjęcie jest za duże.');
 } finally { image.close(); }
};
