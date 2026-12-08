import {useEffect,useState,type ChangeEvent} from "react";
import {ReferenceGallery} from "./ReferenceGallery";
import {readCreationInstructions,writeCreationInstructions,uploadCreationReference,
 deleteCreationReference,downloadCreationReference,type CreationReference} from "../lib/api";
import {listPromptFeedback,savePromptFeedback,type FeedbackEntry,type FeedbackCategory,
 type FeedbackKind,type FeedbackDraft} from "../lib/promptFeedback";
import "./promptLibrary.css";

const feedbackTypes:{value:FeedbackCategory;label:string}[]=[
 {value:"style",label:"Styles graphiques"},
 {value:"composition",label:"Compositions"},
 {value:"typography",label:"Typographie"},
 {value:"images",label:"Images et références"},
 {value:"diagram",label:"Schémas et graphiques"},
 {value:"content",label:"Contenu et rédaction"},
 {value:"animation",label:"Animations"},
 {value:"ergonomics",label:"Ergonomie et lisibilité"},
 {value:"technical",label:"Technique et export"},
 {value:"other",label:"Autre"}
];
const feedbackKinds:{value:FeedbackKind;label:string}[]=[
 {value:"positive",label:"Point positif"},
 {value:"issue",label:"À améliorer"},
 {value:"idea",label:"Idée"},
 {value:"observation",label:"Observation"},
 {value:"choice",label:"Choix de variante"}
];
const typeLabel=(value:FeedbackCategory)=>feedbackTypes.find(c=>c.value===value)?.label??"Autre";
const kindLabel=(value:FeedbackKind)=>feedbackKinds.find(c=>c.value===value)?.label??"Observation";
function ImageThumb({token,reference}:{token:string;reference:CreationReference}){
 const [url,setUrl]=useState("");
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  let alive=true,objectUrl="";
  setUrl("");setFailed(false);
  const run=async()=>{
   try{
    const requestUrl=new URL("/.netlify/functions/workspace",window.location.origin);
    requestUrl.searchParams.set("op","creationReferenceFile");
    requestUrl.searchParams.set("id",reference.id);
    const response=await fetch(requestUrl,{headers:{Authorization:"Bearer "+token},cache:"no-store"});
    if(!response.ok)throw Error("image_unavailable");
    const bytes=await response.arrayBuffer();
    if(!alive)return;
    objectUrl=URL.createObjectURL(new Blob([bytes],{type:reference.mimeType}));
    setUrl(objectUrl);
   }catch{if(alive)setFailed(true);}
  };
  void run();
  return()=>{alive=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[reference.id,reference.mimeType,token]);
 if(failed)return <div className="prompt-image-pending">Aperçu indisponible</div>;
 return url?<img className="prompt-reference-image" src={url} alt={"Image de référence : "+reference.filename}/>:
  <div className="prompt-image-pending">Chargement de l'image…</div>;
}
export function CreationInstructionsStudio({token,presentationId,presentationTitle,onClose}:{token:string;presentationId?:string;presentationTitle?:string;onClose:()=>void;}){
 const [view,setView]=useState<"references"|"journal">("references");
 const [local,setLocal]=useState("");
 const [savedLocal,setSavedLocal]=useState("");
 const [references,setReferences]=useState<CreationReference[]>([]);
 const [feedback,setFeedback]=useState<FeedbackEntry[]>([]);
 const [feedbackLoading,setFeedbackLoading]=useState(false);
 const [feedbackError,setFeedbackError]=useState("");
 const [feedbackFormOpen,setFeedbackFormOpen]=useState(false);
 const [feedbackDraft,setFeedbackDraft]=useState<FeedbackDraft>({
   category:"composition",kind:"observation",content:""
 });
 const [feedbackTypeFilter,setFeedbackTypeFilter]=useState<FeedbackCategory|"all">("all");
 const [feedbackKindFilter,setFeedbackKindFilter]=useState<FeedbackKind|"all">("all");
 const [feedbackOrder,setFeedbackOrder]=useState<"newest"|"oldest">("newest");
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [uploading,setUploading]=useState(false);
 const [removing,setRemoving]=useState<string|null>(null);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 useEffect(()=>{
  let alive=true;setLoading(true);setError("");
  void readCreationInstructions(token,presentationId).then(data=>{
   if(!alive)return;
   setLocal(data.presentation);setSavedLocal(data.presentation);setReferences(data.references??[]);
  }).catch(e=>{if(alive)setError(e instanceof Error?e.message:String(e));}).finally(()=>{if(alive)setLoading(false)});
  return()=>{alive=false};
 },[token,presentationId]);
 useEffect(()=>{
  if(view!=="journal")return;
  let active=true;setFeedbackLoading(true);setFeedbackError("");
  void listPromptFeedback(token).then(entries=>{if(active)setFeedback(entries)})
   .catch(e=>{if(active)setFeedbackError(e instanceof Error?e.message:String(e))})
   .finally(()=>{if(active)setFeedbackLoading(false)});
  return()=>{active=false};
 },[view,token]);
 const dirty=!!presentationId&&local!==savedLocal;
 function leave(){if(dirty&&!window.confirm("Quitter sans enregistrer les modifications ?"))return;onClose();}
 async function saveInstructions(){
  if(saving||!presentationId)return;
  setSaving(true);setError("");setMessage("");
  try{await writeCreationInstructions(token,"presentation",local,presentationId);setSavedLocal(local);setMessage("Consignes du projet enregistrées.");}
  catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{setSaving(false)}
 }
 async function submitFeedback(){
  if(saving||!feedbackDraft.content.trim())return;
  setSaving(true);setFeedbackError("");setMessage("");
  try{
   const item=await savePromptFeedback(token,{...feedbackDraft,content:feedbackDraft.content.trim()});
   setFeedback(items=>[item,...items]);
   setFeedbackDraft({category:"composition",kind:"observation",content:""});
   setFeedbackFormOpen(false);setMessage("Feedback ajouté au journal.");
  }catch(e){setFeedbackError(e instanceof Error?e.message:String(e))}
  finally{setSaving(false)}
 }
 async function uploadFiles(event:ChangeEvent<HTMLInputElement>){
  const files=Array.from(event.currentTarget.files??[]);event.currentTarget.value="";
  if(!files.length)return;
  if(files.length+references.length>24){setError("Limite de 24 références ; supprime une ancienne pièce jointe avant d'en ajouter.");return;}
  setUploading(true);setError("");setMessage("");
  try{
   for(const file of files){
    if(file.size>4_000_000)throw Error("Le fichier "+file.name+" dépasse 4 Mo.");
    const ref=await uploadCreationReference(token,file);
    setReferences(list=>[ref,...list]);
   }
   setMessage("Images ou documents enregistrés dans les références.");
  }catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{setUploading(false)}
 }
 async function removeRef(id:string){
  if(!window.confirm("Supprimer cette référence ?"))return;
  setRemoving(id);setError("");
  try{await deleteCreationReference(token,id);setReferences(list=>list.filter(r=>r.id!==id));}
  catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{setRemoving(null)}
 }
 const filteredFeedback=feedback.filter(entry=>
  (feedbackTypeFilter==="all"||entry.category===feedbackTypeFilter)&&
  (feedbackKindFilter==="all"||entry.kind===feedbackKindFilter))
  .sort((a,b)=>(feedbackOrder==="newest"?-1:1)*
    (new Date(a.createdAt).getTime()-new Date(b.createdAt).getTime()));
 const feedbackGroups:{day:string;items:FeedbackEntry[]}[]=[];
 for(const entry of filteredFeedback){
  const day=new Date(entry.createdAt).toLocaleDateString("fr-FR",{
   weekday:"long",day:"numeric",month:"long",year:"numeric"
  });
  const previous=feedbackGroups[feedbackGroups.length-1];
  if(previous?.day===day)previous.items.push(entry);
  else feedbackGroups.push({day,items:[entry]});
 }
 return <div className="prompt-page">
  <header className="prompt-page-header">
   <button className="prompt-brand prompt-brand-button" title="Retour à Diaporama de singe" onClick={leave}><span className="prompt-brand-mark">◆</span><strong>Diaporama de singe</strong></button>
   <span className="prompt-header-location">Références et retours</span>
   <button className="prompt-close" aria-label="Fermer" onClick={leave}>✕</button>
  </header>
  <div className="prompt-page-body">
   <aside className="prompt-sidebar" aria-label="Références et retours">
    <h2>Ressources</h2>
    <button className={"prompt-nav "+(view==="references"?"active":"")} onClick={()=>setView("references")}><span className="prompt-nav-icon">▧</span>Références visuelles</button>
    <button className={"prompt-nav "+(view==="journal"?"active":"")} onClick={()=>setView("journal")}><span className="prompt-nav-icon">◷</span>Historique des retours</button>
   </aside>
   <main className="prompt-content">
    <div className="prompt-content-head"><div><h1>{view==="references"?"Références visuelles":"Historique des retours"}</h1>
     <p>{view==="references"?"Les règles générales sont définies dans le skill ChatGPT. Les références sont facultatives.":"Historique des critiques et choix, sans règles automatiques."}</p></div></div>
    {loading?<div className="prompt-panel">Chargement…</div>:<>
      {view==="journal"&&<section className="prompt-feedback-section">
       <div className="prompt-feedback-toolbar">
        <div className="prompt-feedback-filter">
         <label htmlFor="feedback-type-filter">Typologie</label>
         <select id="feedback-type-filter" value={feedbackTypeFilter}
          onChange={e=>setFeedbackTypeFilter(e.target.value as FeedbackCategory|"all")}>
          <option value="all">Tous les thèmes</option>
          {feedbackTypes.map(type=><option key={type.value} value={type.value}>{type.label}</option>)}
         </select>
        </div>
        <div className="prompt-feedback-filter">
         <label htmlFor="feedback-kind-filter">Nature</label>
         <select id="feedback-kind-filter" value={feedbackKindFilter}
          onChange={e=>setFeedbackKindFilter(e.target.value as FeedbackKind|"all")}>
          <option value="all">Tous les retours</option>
          {feedbackKinds.map(type=><option key={type.value} value={type.value}>{type.label}</option>)}
         </select>
        </div>
        <div className="prompt-feedback-filter">
         <label htmlFor="feedback-sort">Date</label>
         <select id="feedback-sort" value={feedbackOrder}
          onChange={e=>setFeedbackOrder(e.target.value as "newest"|"oldest")}>
          <option value="newest">Plus récents d’abord</option>
          <option value="oldest">Plus anciens d’abord</option>
         </select>
        </div>
        <button className="prompt-primary prompt-feedback-add"
         onClick={()=>setFeedbackFormOpen(open=>!open)}>
         {feedbackFormOpen?"Fermer":"+ Ajouter un feedback"}
        </button>
       </div>
       {feedbackFormOpen&&<form className="prompt-panel prompt-feedback-composer"
        onSubmit={e=>{e.preventDefault();void submitFeedback();}}>
        <h2>Ajouter un retour</h2>
        <div className="prompt-feedback-composer-fields">
         <div className="prompt-form-field"><label htmlFor="new-feedback-type">Thème</label>
          <select id="new-feedback-type" value={feedbackDraft.category}
           onChange={e=>setFeedbackDraft(d=>({...d,category:e.target.value as FeedbackCategory}))}>
           {feedbackTypes.map(type=><option key={type.value} value={type.value}>{type.label}</option>)}
          </select></div>
         <div className="prompt-form-field"><label htmlFor="new-feedback-kind">Nature</label>
          <select id="new-feedback-kind" value={feedbackDraft.kind}
           onChange={e=>setFeedbackDraft(d=>({...d,kind:e.target.value as FeedbackDraft["kind"]}))}>
           {feedbackKinds.filter(x=>x.value!=="choice").map(type=>
            <option key={type.value} value={type.value}>{type.label}</option>)}
          </select></div>
        </div>
        <div className="prompt-form-field">
         <label htmlFor="new-feedback-text">Feedback</label>
         <textarea id="new-feedback-text" rows={4} maxLength={2400}
          placeholder="Décris ce qui fonctionne, ce qui devrait changer ou une idée à retenir."
          value={feedbackDraft.content}
          onChange={e=>setFeedbackDraft(d=>({...d,content:e.target.value}))}/>
        </div>
        <div className="prompt-editor-actions"><button type="submit" className="prompt-primary"
         disabled={saving||!feedbackDraft.content.trim()}>
         {saving?"Enregistrement…":"Enregistrer le feedback"}</button></div>
       </form>}
       {feedbackError&&<div className="prompt-message error" role="alert">{feedbackError}</div>}
       {feedbackLoading?<p className="prompt-feedback-empty">Chargement du journal…</p>:
        <div className="prompt-feedback-timeline">
         <p className="prompt-feedback-count">{filteredFeedback.length} retour(s) affiché(s)</p>
         {feedbackGroups.length===0?<div className="prompt-empty">
          <strong>Aucun retour pour ces critères</strong>
          <p>Ajoute un feedback pour commencer à documenter tes préférences.</p>
         </div>:feedbackGroups.map(group=><section key={group.day} className="prompt-feedback-day">
          <h2>{group.day}</h2>
          {group.items.map(entry=><article key={entry.id} className="prompt-feedback-entry">
           <div className="prompt-feedback-entry-header">
            <span className="prompt-feedback-category">{typeLabel(entry.category)}</span>
            <span className={"prompt-feedback-kind feedback-"+entry.kind}>{kindLabel(entry.kind)}</span>
            <time dateTime={entry.createdAt}>
             {new Date(entry.createdAt).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"})}
            </time>
           </div>
           <p>{entry.content}</p>
           {entry.source==="variant"&&<small className="prompt-feedback-source">
            Variante enregistrée{entry.presentationTitle?" · "+entry.presentationTitle:""}
           </small>}
           {entry.source==="note"&&<small className="prompt-feedback-source">Feedback ajouté au journal</small>}
          </article>)}
         </section>)}
        </div>}
       <p className="prompt-note">
        Les préférences issues de clics sur les variantes sont des choix enregistrés, pas des critiques explicites. Les commentaires des conversations ChatGPT ne sont pas importés automatiquement.
       </p>
      </section>}
      {view==="references"&&<section className="prompt-panel">
       <h2>Exemples visuels</h2>
       <p>Ajoute des captures d'écran, des images PNG/JPG/WebP, des PDF ou des PowerPoint. Les images sont présentées directement en miniature ; elles peuvent être plus simples à interpréter que des fichiers de présentation.</p>
       <div className="creation-reference-list">
        {references.map(ref=><div key={ref.id} className="creation-reference-entry">
         {ref.mimeType.startsWith("image/")&&<ImageThumb token={token} reference={ref}/>}
         <div className="creation-reference-item">
          <button className="creation-reference-name" onClick={()=>void downloadCreationReference(token,ref)}>
           {ref.filename}<small>{(ref.sizeBytes/1e6).toFixed(2)} Mo</small></button>
          <button className="creation-reference-remove" disabled={removing===ref.id}
           aria-label={"Supprimer "+ref.filename} onClick={()=>void removeRef(ref.id)}>×</button>
         </div>
         {!ref.mimeType.startsWith("image/")&&<ReferenceGallery token={token} reference={ref}/>}
        </div>)}
       </div>
       <label className="creation-reference-upload">
        {uploading?"Ajout en cours…":"+ Ajouter des images ou documents"}
        <input type="file" multiple accept=".png,.jpg,.jpeg,.webp,.pptx,.pdf,.html,.htm,.json"
         disabled={uploading||references.length>=24} onChange={e=>void uploadFiles(e)}/>
       </label>
       <p className="prompt-note">{references.length} / 24 fichiers ; 4 Mo maximum chacun.</p>
      </section>}
      {view==="references"&&presentationId&&<section className="prompt-panel">
       <h2>Consignes propres à cette présentation</h2><p>{presentationTitle||"Présentation actuelle"}</p>
       <textarea className="prompt-editor-large" style={{minHeight:135}} aria-label="Instructions locales" value={local} onChange={e=>setLocal(e.target.value)}/>
       <div className="prompt-editor-actions"><button className="prompt-primary" disabled={saving||!dirty} onClick={()=>void saveInstructions()}>Enregistrer</button></div>
      </section>}
    </>}
    {error&&<p role="alert" className="prompt-message error">{error}</p>}
    {message&&<p role="status" className="prompt-message success">{message}</p>}
   </main>
  </div>
 </div>;
}
