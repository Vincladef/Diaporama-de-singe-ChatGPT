import type {SlideDocument} from "../domain/slide.ts";
import {getSlide,createVariants} from "./store.ts";
import {getCreationInstructions} from "./instructions.ts";
import {generateVisualReferencePages,readVisualReferenceImage,searchVisualReferencePages} from "./referencePages.ts";
import {prepareIndependentVariants,type IndependentVariantInput} from "../variants/independent.ts";
import {inferPurpose} from "../preferences/profile.ts";
import {listRelevantVisualPreferences,VisualReferenceUsedSchema} from "./visualPreferences.ts";


export async function prepareIndependentVariantBrief(slideId:string,loadReferences=false){
  const slide=await getSlide(slideId,"full");
  if(!("document" in slide))throw Error("slide_not_found");
  const instructions=await getCreationInstructions(slide.presentation_id);
  const purpose=inferPurpose(slide.document,slide.notes);
  const preferences=await listRelevantVisualPreferences(slide.presentation_id,purpose.kind,true);
  let references=loadReferences?await searchVisualReferencePages({limit:7,kind:purpose.kind}):{pages:[]};
  const warnings:string[]=[];
  if(loadReferences&&!references.pages.length){
    const firstPptx=instructions.references.find(r=>r.mimeType.includes("presentationml.presentation"));
    if(firstPptx){
      try{
        await generateVisualReferencePages(firstPptx.id,1,3);
        references=await searchVisualReferencePages({limit:7,kind:purpose.kind});
      }catch(e){
        warnings.push("L'aperçu PowerPoint n'a pas pu être préparé : "+(e instanceof Error?e.message:"erreur inconnue"));
      }
    }
  }
  const chosen=references.pages.filter(p=>p.selected).slice(0,3);
  const selectedImages=await Promise.all(chosen.map(async reference=>{
    try{
      const im=await readVisualReferenceImage(reference.referenceId,reference.slideNumber);
      return {referenceId:reference.referenceId,slideNumber:reference.slideNumber,
        visualKind:reference.visualKind,layout:reference.layout,
        mimeType:im.mimeType,base64:im.base64};
    }catch(e){
      warnings.push("Capture de référence inaccessible : "+reference.referenceId+" #"+reference.slideNumber);
      return null;
    }
  }));
  return {
    slideId, presentationId:slide.presentation_id,revision:slide.revision,
    source:{document:slide.document,notes:slide.notes,semanticPurpose:purpose},
    globalAndLocalInstructions:instructions.effective,
    visualPreferenceMemory:preferences,
    visualReferences:chosen.map(p=>({referenceId:p.referenceId,slideNumber:p.slideNumber,
      visualKind:p.visualKind,composition:p.layout.composition,score:p.score})),
    previewImages:selectedImages.filter(x=>x!==null),
    variantCountRange:[2,8],
    generator:"ChatGPT via MCP (aucun modèle externe n'est appelé par le serveur)",
    warnings
  };
}
export async function saveIndependentVariants(
  slideId:string,expectedRevision:number,
  variants:IndependentVariantInput[]
){
  const slide=await getSlide(slideId,"full");
  if(!("document" in slide))throw Error("slide_not_found");
  if(slide.revision!==expectedRevision)throw Error("revision_conflict");
  const prepared=prepareIndependentVariants({document:slide.document,notes:slide.notes},variants);
  if(!prepared.report.independent){
    return {saved:false,reason:"variants_not_independent",
      ...prepared.report,created:0,variants:[]};
  }
  const purpose=inferPurpose(slide.document,slide.notes);
  const saved=await createVariants(slideId,prepared.variants.map((candidate,index)=>({
    ...candidate,
    designContext:{
      designIntent:variants[index]!.designIntent,
      referenceObservation:variants[index]!.referenceObservation??"",
      referencesUsed:VisualReferenceUsedSchema.parse(variants[index]!.referencesUsed??[]),
      visualKind:purpose.kind,
    },
  })),expectedRevision);
  return {saved:true,...saved,report:prepared.report,sourceRevision:expectedRevision,
    activeSlideUnchanged:true};
}
