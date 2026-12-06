export async function savePNG(canvas,stage) {
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(!blob) throw new Error('لم أتمكن من حفظ الصورة.');
  const href=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=href;
  link.download='pencil-studio-'+String(stage).padStart(2,'0')+'.png';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(href),30000);
}

export async function printStages(destination,stages,drawing,lessons,options) {
  destination.replaceChildren();
  const pending=[];
  for(const stage of stages) {
    const [name,pencil,description]=lessons[stage-1];
    const page=document.createElement('section');page.className='print-page';
    const title=document.createElement('h2');title.textContent=stage+' — '+name;
    const image=document.createElement('img');
    const drawingCanvas=drawing.draw(stage,options);
    const ink=document.createElement('canvas');
    ink.width=drawingCanvas.width;ink.height=drawingCanvas.height;
    const gray=ink.getContext('2d');
    gray.drawImage(drawingCanvas,0,0);
    const pixels=gray.getImageData(0,0,ink.width,ink.height);
    for(let i=0;i<pixels.data.length;i+=4){
      const value=Math.round(pixels.data[i]*0.2126+pixels.data[i+1]*0.7152+pixels.data[i+2]*0.0722);
      pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=value;
    }
    gray.putImageData(pixels,0,0);
    image.src=ink.toDataURL('image/png');
    pending.push(image.decode());
    const text=document.createElement('p');text.textContent=description+' · القلم '+pencil;
    page.append(title,image,text);destination.append(page);
    // Let the browser handle input and reflow between full-page renders.
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  await Promise.all(pending);
  window.print();
}
