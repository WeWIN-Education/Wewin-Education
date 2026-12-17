import {mediaPath} from './media.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const palette=[['red','#e65055'],['blue','#287bd0'],['green','#40a35a'],['yellow','#f3ce37'],['purple','#9560c8'],['orange','#ee9445'],['pink','#eb86b0'],['brown','#996943'],['black','#30323b'],['white','#ffffff']];
function namesWithCoordinates(spec){return spec.names.map((n,i)=>({...n,x:i<3?150+i*350:125+(i-3)*250,y:i<3?44:spec.imageHeight+162}));}
export function personAtPoint(spec,x,y){
 const h=spec.imageHeight||667;
 const hits=spec.targets.map(target=>({target,distance:((x-target.x*10)/Math.max(target.rx*10,70))**2+((y-100-target.y*h/100)/(target.ry*h/100))**2})).filter(hit=>hit.distance<=1).sort((a,b)=>a.distance-b.distance);
 return hits[0]?.target;
}
export function matchScene(part,links,selectedName,{readOnlyLabel}={}){
 const s=part.interaction,h=s.imageHeight||667,names=namesWithCoordinates({...s,imageHeight:h}),bound={...links,[s.example.name]:s.example.target};
 const lines=Object.entries(bound).map(([name,id])=>{const n=names.find(n=>n.id===name),target=s.targets.find(t=>t.id===id);return n&&target?`<line x1="${n.x}" y1="${n.y+(n.y<100?18:-18)}" x2="${target.x*10}" y2="${100+target.y*h/100}" class="picture-link ${name===s.example.name?'example-link':''} ${selectedName===name?'selected-link':''}"/>`:'';}).join('');
 const attrs=readOnlyLabel?`role="img" aria-label="${esc(readOnlyLabel)}"`:`data-interaction="match" data-part="${part.id}" role="group" aria-label="Listen and draw lines from names to people"`;
 const controls=readOnlyLabel?'':`<line class="picture-link drag-preview" x1="0" y1="0" x2="0" y2="0" hidden/>${s.targets.map((t,i)=>`<g role="button" tabindex="${t.id===s.example.target?-1:0}" data-person="${t.id}" aria-label="Person ${i+1}${t.id===s.example.target?', example':''}" ${t.id===s.example.target?'aria-disabled="true"':''}><rect class="person-hit" x="${t.x*10-Math.max(t.rx*20,140)/2}" y="${100+(t.y-t.ry)*h/100}" width="${Math.max(t.rx*20,140)}" height="${t.ry*2*h/100}" rx="16"/></g>`).join('')}`;
 const labels=names.map(n=>`<g ${readOnlyLabel?'':`role="button" tabindex="${n.id===s.example.name?-1:0}" data-name="${esc(n.id)}" aria-label="${esc(n.label)}${n.id===s.example.name?', example':''}" aria-pressed="${selectedName===n.id}" ${n.id===s.example.name?'aria-disabled="true"':''}`}><rect class="name-hit ${selectedName===n.id?'chosen':''}" x="${n.x-72}" y="${n.y-28}" width="144" height="56" rx="14"/><text x="${n.x}" y="${n.y+9}" text-anchor="middle" class="name-text">${esc(n.label)}</text></g>`).join('');
 return `<svg class="interactive-picture match-picture${readOnlyLabel?' review-picture-static':''}" ${attrs} viewBox="0 0 1000 ${h+220}"><image href="assets/${mediaPath(s.image)}" x="0" y="100" width="1000" height="${h}"/>${lines}${controls}${labels}</svg>`;
}
export function paintScene(part,areas,{readOnlyLabel}={}){
 const s=part.interaction,exampleColor=palette.find(c=>c[0]===s.example?.color)?.[1];
 const attrs=readOnlyLabel?`role="img" aria-label="${esc(readOnlyLabel)}"`:`data-interaction="paint" data-part="${part.id}" role="group" aria-label="Listen, find the objects, colour and write"`;
 const regions=s.regions.map((r,i)=>{
  const val=areas[r.id]||{},color=palette.find(c=>c[0]===val.color)?.[1];
  if(readOnlyLabel&&!color&&!val.word)return '';
  return `<g ${readOnlyLabel?'':`role="button" tabindex="0" data-region="${r.id}" aria-label="Picture area ${i+1}"`}><path d="${r.path}" class="paint-hit" fill="${color||'transparent'}" style="${color?'mix-blend-mode:multiply;fill-opacity:.78':''}"/><text x="${r.cx}" y="${r.cy}" text-anchor="middle" class="picture-word">${esc(val.word||'')}</text></g>`;
 }).join('');
 return `<svg class="interactive-picture paint-picture${readOnlyLabel?' review-picture-static':''}" ${attrs} viewBox="0 0 ${s.width} ${s.height}"><image href="assets/${mediaPath(s.image)}" x="0" y="0" width="${s.width}" height="${s.height}"/>${exampleColor?`<path d="${s.example.path}" fill="${exampleColor}" style="mix-blend-mode:multiply;fill-opacity:.78;pointer-events:none" aria-hidden="true"/>`:''}${regions}</svg>`;
}
export function pictureTools(part,{selectedName,tool,color,wordArea,areas,canUndo}){
 const s=part.interaction;
 if(s.type==='match'){const linked=Object.keys(areas||{}).length;return `<h3>Listen and draw lines</h3><p>Drag a name to a person, or choose a name and then a person.</p><p class="picture-current" role="status">${selectedName?`Selected name: <strong>${esc(selectedName)}</strong>`:'Choose a name to begin.'}</p><p class="small muted">${Math.min(linked,part.questionCount||5)} lines drawn. The example does not count.</p><button class="btn" data-action="remove-line" ${!selectedName||!areas?.[selectedName]?'disabled':''}>Erase selected line</button>`;}
 const painted=Object.values(areas||{}).filter(v=>v.color).length,written=Object.values(areas||{}).filter(v=>v.word).length;
 return `<h3>Listen, colour${s.writeCount?' and write':''}</h3><p>Find each place in the picture yourself. Choose a tool, then click or tap the picture.</p><div class="picture-tool-tabs" role="group" aria-label="Picture tools">${[['colour','Colour'],...(s.writeCount?[['write','Write']]:[]),['erase','Erase']].map(([id,title])=>`<button class="btn ${tool===id?'selected':''}" data-action="picture-tool" data-value="${id}" aria-pressed="${tool===id}">${title}</button>`).join('')}</div>${tool==='colour'?`<div class="colour-palette" role="group" aria-label="Colours">${palette.map(([name,hex])=>`<button class="colour-choice" data-action="picture-colour" data-value="${name}" aria-pressed="${name===color}"><span class="swatch" style="--swatch:${hex}"></span>${name[0].toUpperCase()+name.slice(1)}</button>`).join('')}</div>`:''}${tool==='write'?wordArea?`<label class="word-entry-label" for="picture-word-input">Write in the selected place</label><input class="answer-input picture-word-input" id="picture-word-input" data-word-region="${wordArea}" type="text" maxlength="80" autocomplete="off" value="${esc(areas[wordArea]?.word||'')}" placeholder="Write one word"><button class="btn" data-action="finish-word">Done</button>`:'<p class="picture-current">Choose a place in the picture where you want to write.</p>':''}<p class="small muted">${painted}/${s.paintCount} objects coloured${s.writeCount?` · ${written}/${s.writeCount} words written`:''}</p><button class="btn" data-action="undo-picture" ${!canUndo?'disabled':''}>Undo</button>`;
}
export function bindPictureInteractions(root,{part,selectName,connect,region}){
 let drag=null;
 root.querySelectorAll('[data-name]').forEach(el=>el.addEventListener('pointerdown',event=>{
  if(el.getAttribute('aria-disabled')==='true')return;selectName(el.dataset.name,false);const svg=el.closest('svg'),box=el.querySelector('rect');drag={name:el.dataset.name,svg};
  const line=svg.querySelector('.drag-preview');line.removeAttribute('hidden');line.setAttribute('x1',Number(box.getAttribute('x'))+72);line.setAttribute('y1',Number(box.getAttribute('y'))+28);line.setAttribute('x2',line.getAttribute('x1'));line.setAttribute('y2',line.getAttribute('y1'));
  el.classList.add('is-dragging');svg.setPointerCapture(event.pointerId);event.preventDefault();
 }));
 const move=event=>{if(!drag)return;const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(drag.svg.getScreenCTM().inverse());const line=drag.svg.querySelector('.drag-preview');line.setAttribute('x2',point.x);line.setAttribute('y2',point.y);};
 const up=event=>{if(!drag)return;const current=drag;drag=null;const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(current.svg.getScreenCTM().inverse()),target=personAtPoint(part.interaction,point.x,point.y);current.svg.querySelector('.drag-preview')?.setAttribute('hidden','');if(current.svg.hasPointerCapture(event.pointerId))current.svg.releasePointerCapture(event.pointerId);if(target&&target.id!==part.interaction.example.target)connect(current.name,target.id);else selectName(current.name,true);};
 root.onpointermove=move;root.onpointerup=up;root.onpointercancel=()=>{drag?.svg.querySelector('.drag-preview')?.setAttribute('hidden','');drag=null;};
 root.querySelectorAll('[data-name],[data-person],[data-region]').forEach(el=>{
  const activate=event=>{if(el.getAttribute('aria-disabled')==='true')return;if(el.dataset.name)selectName(el.dataset.name,true);if(el.dataset.person){const svg=el.closest('svg');const point=event.type==='click'?new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse()):null;const target=point?personAtPoint(part.interaction,point.x,point.y):{id:el.dataset.person};if(target)connect(null,target.id);}if(el.dataset.region)region(el.dataset.region);};
  el.addEventListener('click',activate);el.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();activate(event);}});
 });
}
