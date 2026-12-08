import {useEffect,useState} from "react";
import {command} from "../lib/api";
import {BUILTIN_TEMPLATES,packSchema,type LayoutTemplate,type TemplatePack} from "../variants/templates";
type StoredPack={id:string;pack:TemplatePack;created_at:string};
export type TemplateSelection="all"|"builtin"|string;
export function useTemplatePacks(token:string){
 const [packs,setPacks]=useState<StoredPack[]>([]);
 const [error,setError]=useState("");
 const [loading,setLoading]=useState(true);
 useEffect(()=>{
  let active=true;setLoading(true);
  void command<{packs:StoredPack[]}>(token,{action:"listLayoutPacks"}).then(r=>{if(active){setPacks(r.packs??[]);setError("");}}).catch(e=>{if(active)setError(e instanceof Error?e.message:String(e));}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[token]);
 async function save(pack:TemplatePack){
  const r=await command<{item:StoredPack}>(token,{action:"saveLayoutPack",pack});
  setPacks(p=>[r.item,...p]);return r.item.id;
 }
 async function remove(id:string){
  await command(token,{action:"deleteLayoutPack",id});
  setPacks(p=>p.filter(x=>x.id!==id));
 }
 return {packs,error,loading,save,remove};
}
function Preview({template}:{template:LayoutTemplate}){
 return <svg viewBox="0 0 160 90" aria-label={template.name} style={{width:96,height:54,display:"block",background:"#edf1f3",borderRadius:3}}>
  {template.slots.map((s,i)=><rect key={i} x={s.x*160} y={s.y*90} width={s.w*160} height={s.h*90} fill={s.role==="image"?"#83a9bf":s.role==="title"?"#304e63":"#b9c9d2"} rx="1"/>)}
 </svg>;
}
export function TemplateLibrary({library,selected,onSelect}:{library:ReturnType<typeof useTemplatePacks>;selected:TemplateSelection;onSelect:(v:TemplateSelection)=>void}){
 const [expanded,setExpanded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [license,setLicense]=useState("Usage personnel ; droits de redistribution non vérifiés");
 const [pending,setPending]=useState<{pack:TemplatePack;skipped:number}|null>(null);
 const [chosen,setChosen]=useState<number[]>([]);
 const [url,setUrl]=useState("");
 async function openFile(file:File){
  setBusy(true);setError("");setPending(null);
  try{
   if(file.size>45_000_000)throw Error("Fichier trop volumineux.");
   const result=/\.json$/i.test(file.name)
     ?{pack:packSchema.parse(JSON.parse(await file.text())),skipped:0}
     :/\.(pptx|potx)$/i.test(file.name)
       ?await (await import("../variants/importTemplates")).importPowerPointTemplates(await file.arrayBuffer(),file.name,license)
       :(()=>{throw Error("Choisissez un PPTX, POTX ou JSON de modèles.");})();
   setPending(result);setChosen(result.pack.templates.map((_,i)=>i));
  }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
 }
 async function openRemote(){
  setError("");setBusy(true);setPending(null);
  try{
   const u=new URL(url.trim());
   if(u.protocol!=="https:"||u.hostname!=="raw.githubusercontent.com"||u.username||u.password||u.port||! /\.(pptx|potx|json)$/i.test(u.pathname))
    throw Error("Utilisez l’URL raw.githubusercontent.com d’un PPTX, POTX ou JSON public.");
   const response=await fetch(u.href,{credentials:"omit",redirect:"error",signal:AbortSignal.timeout(15000)});
   if(!response.ok||!response.body)throw Error("Téléchargement impossible.");
   const reader=response.body.getReader(),chunks:Uint8Array<ArrayBuffer>[]=[];let total=0;
   try{while(true){const {done,value}=await reader.read();if(done)break;if(!value)continue;total+=value.byteLength;if(total>45_000_000)throw Error("Fichier trop volumineux.");chunks.push(new Uint8Array(value));}}finally{await reader.cancel().catch(()=>{});}
   const file=new File(chunks,u.pathname.split("/").pop()??"modeles.json");await openFile(file);
  }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
 }
 async function save(){
  if(!pending||!chosen.length)return;
  setBusy(true);setError("");
  try{
   const pack={...pending.pack,templates:pending.pack.templates.filter((_,i)=>chosen.includes(i))};
   const id=await library.save(pack);setPending(null);onSelect(id);
  }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
 }
 const current=selected==="builtin"?BUILTIN_TEMPLATES:library.packs.find(p=>p.id===selected)?.pack.templates;
 return <section className="variant-gallery-entry" aria-label="Bibliothèque de modèles">
  <button type="button" className="variant-gallery-card" onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}><span className="variant-gallery-label"><b>Modèles</b><span>{6+library.packs.reduce((n,p)=>n+p.pack.templates.length,0)}</span></span></button>
  <label>Bibliothèque <select aria-label="Choisir un pack de modèles" value={selected} onChange={e=>onSelect(e.target.value)}>
   <option value="all">Toutes les compositions</option><option value="builtin">Slidev (6 dispositions)</option>
   {library.packs.map(p=><option key={p.id} value={p.id}>{p.pack.name} ({p.pack.templates.length})</option>)}
  </select></label>
  {expanded&&<div className="quick-variant-content">
   <small>Importez les zones des masques PowerPoint ou d’exemples. Aucun texte, média ni code externe n’est repris. Le thème actuel reste inchangé.</small>
   <label>Licence / droits d’utilisation<input value={license} maxLength={180} onChange={e=>setLicense(e.target.value)} disabled={busy}/></label>
   <label>Importer PPTX, POTX ou JSON<input type="file" accept=".pptx,.potx,.json" disabled={busy} onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value="";if(f)void openFile(f);}}/></label>
   <label>URL GitHub brute<input value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://raw.githubusercontent.com/…" disabled={busy}/></label>
   <button type="button" disabled={busy||!url.trim()} onClick={()=>void openRemote()}>Importer depuis GitHub</button>
   <small><a href="https://www.slidescarnival.com/" target="_blank" rel="noreferrer">SlidesCarnival</a> | <a href="https://sli.dev/resources/theme-gallery" target="_blank" rel="noreferrer">Slidev</a> | <a href="https://github.com/marp-team/marp-core/tree/main/themes" target="_blank" rel="noreferrer">Marp</a> : téléchargez les modèles compatibles. Respectez leurs licences.</small>
   {busy&&<small role="status">Analyse ou enregistrement…</small>}
   {pending&&<div>
    <strong>{pending.pack.name} : {pending.pack.templates.length} dispositions</strong>
    <small>{pending.skipped} doublons ou dispositions incompatibles ignorés.</small>
    <div style={{maxHeight:280,overflowY:"auto"}}>{pending.pack.templates.map((t,i)=><label key={t.id+"-"+i} style={{display:"flex",alignItems:"center",gap:6,marginBlock:4}}><input type="checkbox" checked={chosen.includes(i)} onChange={e=>setChosen(old=>e.target.checked?[...old,i]:old.filter(x=>x!==i))}/><Preview template={t}/><small>{t.name}</small></label>)}</div>
    <button type="button" disabled={busy||!chosen.length} onClick={()=>void save()}>Enregistrer {chosen.length} modèles</button>
    <button type="button" disabled={busy} onClick={()=>setPending(null)}>Annuler</button>
   </div>}
   {current&&<details><summary>Dispositions du pack ({current.length})</summary>{current.map((t,i)=><div key={t.id+"-"+i} style={{display:"flex",alignItems:"center",gap:8,marginBlock:6}}><Preview template={t}/><small>{t.name}<br/>{t.url?<a href={t.url} target="_blank" rel="noreferrer">Source</a>:t.source}<br/>{t.license}</small></div>)}</details>}
   {selected!=="all"&&selected!=="builtin"&&<button type="button" disabled={busy} onClick={()=>{if(window.confirm("Retirer ce pack de la bibliothèque ? Les diapositives déjà créées restent intactes.")){setBusy(true);void library.remove(selected).then(()=>onSelect("all")).catch(e=>setError(String(e))).finally(()=>setBusy(false));}}}>Retirer le pack</button>}
  </div>}
  {library.loading&&<small>Chargement des packs…</small>}
  {(error||library.error)&&<p role="alert" className="variant-gallery-hint">{error||library.error}</p>}
 </section>;
}
