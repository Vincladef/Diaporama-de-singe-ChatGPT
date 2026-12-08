import {z} from "zod";
import {getDeck,listVariants,type DbSlide} from "./store.ts";
import {getCreationInstructions} from "./instructions.ts";
import {layoutSignature} from "../variants/independent.ts";
import {inspectMarkupMedia} from "../quality/markupMedia.ts";
import {inspectExport} from "../export/preflight.ts";
import {database} from "./security.ts";
import type {SlideDocument} from "../domain/slide.ts";

const id=z.uuid();
type Alternative={id:string;name:string;document:SlideDocument;notes:string;created_at:string};

export async function prepareDeckWorkflow(presentationId:string,offset=0,limit=20){
 id.parse(presentationId);
 const [deck,instructions]=await Promise.all([getDeck(presentationId,"full",offset,limit),getCreationInstructions(presentationId)]);
 const slides=deck.slides as DbSlide[];
 return {
   presentation:{id:presentationId,title:String((deck.presentation as {title:string}).title)},
   offset,slideCount:slides.length,nextOffset:deck.nextOffset,
   instructions:instructions.effective,
   sources:slides.map(s=>({slideId:s.id,revision:s.revision,position:s.position,notes:s.notes,document:s.document})),
   autonomousWebGenerationAvailable:false,
 };
}

export async function verifyDeckWorkflow(presentationId:string,offset=0,limit=40,expectedVariants?:number){
 id.parse(presentationId);
 const result=await getDeck(presentationId,"full",offset,limit);
 const slides=result.slides as DbSlide[];
 if(!slides.length)return {presentationId,offset,slideCount:0,nextOffset:result.nextOffset,slides:[]};
 const all=await Promise.all(slides.map(s=>listVariants(s.id,true)));
 const db=database();
 const captures=await db.query(
   "SELECT s.slide_id::text AS slide_id,s.variant_id::text AS variant_id,"+
   "COUNT(c.pass)::int AS captures FROM public.slide_visual_review_sessions s "+
   "JOIN public.slide_visual_review_captures c ON c.session_id=s.id "+
   "WHERE s.slide_id = ANY($1::uuid[]) GROUP BY s.slide_id,s.variant_id",
   [slides.map(s=>s.id)]);
 const counts=new Map<string,number>(captures.map(r=>[
   String(r.slide_id)+":"+String(r.variant_id),Number(r.captures)]));
 const feedback=await db.query(
   "SELECT slide_id::text AS slide_id,kind,COUNT(*)::int AS count "+
   "FROM public.slide_visual_preferences WHERE slide_id=ANY($1::uuid[]) "+
   "GROUP BY slide_id,kind",[slides.map(s=>s.id)]);
 const completed=slides.map((s,index)=>{
   const variants=all[index] as Alternative[];
   const intentional=variants.filter(v=>!v.name.startsWith("Historique r")&&
     !v.name.startsWith("A · Original (automatique)"));
   // Historical backups are not three independently generated visual directions.
   const recent=intentional.slice(0,expectedVariants??8);
   const signatures=new Set(recent.map(v=>layoutSignature(v.document)));
   const images=recent.map(v=>({id:v.id,name:v.name,
     count:inspectMarkupMedia(v.document).imageCount+
       v.document.elements.filter(e=>e.type==="image").length}));
   const animations=recent.map(v=>({id:v.id,name:v.name,
     clickCount:v.document.animations.filter(a=>a.trigger==="click").length,
     orphanSelectors:v.document.animations.filter(a=>{
       if(a.targetElementId)return !v.document.elements.some(e=>e.id===a.targetElementId);
       return a.targetSelector?.startsWith("#")&&!v.document.freeform?.html.includes(a.targetSelector.slice(1));
     }).length}));
   const exportReport=inspectExport([{document:s.document,notes:s.notes},
     ...recent.map(v=>({document:v.document,notes:v.notes}))]);
   const issues:string[]=[];
   if(expectedVariants!==undefined&&recent.length<expectedVariants)issues.push("Expected "+expectedVariants+" persisted alternatives, found "+recent.length);
   const repeatedLayouts=signatures.size<recent.length;
   if(animations.some(a=>a.orphanSelectors))issues.push("Animation selectors without a target");
   const notesPreserved=recent.every(v=>!s.notes.trim()||v.notes?.includes(s.notes.trim()));
   if(!notesPreserved)issues.push("Source notes not preserved");
   const visualCaptures=recent.map(v=>({
     variantId:v.id,name:v.name,capturedImages:counts.get(s.id+":"+v.id)??0,
   }));
   const photos=images.reduce((sum,v)=>sum+v.count,0);
   return {
     slideId:s.id,position:s.position,variantCount:intentional.length,
     independentCompositions:signatures.size,repeatedLayouts,photos,images,animations,
     visualCaptures,actualPixelReviewCompleted:visualCaptures.length>0&&visualCaptures.every(v=>v.capturedImages>0),
     notesPreserved,
     export:exportReport.slides.map(x=>({mode:x.mode,issues:x.warnings})),
     preferences:feedback.filter(p=>p.slide_id===s.id).map(p=>({kind:p.kind,count:Number(p.count)})),
     readyForVisualReview:issues.length===0,issues,
   };
 });
 return {presentationId,offset,slideCount:slides.length,nextOffset:result.nextOffset,expectedVariants:expectedVariants??null,
   requestedVariantCountMet:expectedVariants===undefined?null:completed.every(x=>x.variantCount>=expectedVariants),
   compositionDiversificationVerified:completed.every(x=>!x.repeatedLayouts),
   pixelCaptureStatus:"Only persisted Chromium captures are counted, not static audits or signed preview URLs.",
   allPixelCapturesStored:completed.every(x=>x.actualPixelReviewCompleted),
   allReadyForReview:completed.every(x=>x.readyForVisualReview),
   slides:completed,
 };
}
