import JSZip from "jszip";
import {XMLParser} from "fast-xml-parser";
import {assertPowerPointArchiveBudget} from "../import/parse.ts";
import {templateSchema,packSchema,type LayoutSlot,type LayoutTemplate,type TemplatePack} from "./templates.ts";
type Rec=Record<string,unknown>;
const rec=(v:unknown):Rec=>v&&typeof v==="object"&&!Array.isArray(v)?v as Rec:{};
const arr=(v:unknown):unknown[]=>v==null?[]:Array.isArray(v)?v:[v];
const str=(v:unknown)=>typeof v==="string"?v:"";
const parser=new XMLParser({ignoreAttributes:false,attributeNamePrefix:"@_",parseTagValue:false,parseAttributeValue:false,processEntities:false});
function parse(xml:string){if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error("Déclaration XML interdite.");return rec(parser.parse(xml));}
const read=async(z:JSZip,p:string)=>{const entry=z.file(p);return entry?parse(await entry.async("string")):{};};
function partRel(z:JSZip,path:string,type:string):Promise<string|undefined>{
 return (async()=>{
  const parts=path.split("/"),filename=parts.pop()!,base=parts.join("/");
  const data=await read(z,base+"/_rels/"+filename+".rels");
  for(const entry of arr(rec(data.Relationships).Relationship)){
   const r=rec(entry);if(!str(r["@_Type"]).endsWith("/"+type)||r["@_TargetMode"]==="External")continue;
   const target=str(r["@_Target"]);if(!target)continue;
   const stack:string[]=target.startsWith("/")?[]:[...parts];
   for(const segment of target.split("/")){if(segment==="..")stack.pop();else if(segment&&segment!==".")stack.push(segment);}
   const resolved=stack.join("/");if(resolved.startsWith("ppt/")&&z.file(resolved))return resolved;
  }
 })();
}
type Shape={role:LayoutSlot["role"];idx:string;kind:string;box:LayoutSlot|null};
function shapes(root:Rec,w:number,h:number,placeholderOnly:boolean):Shape[]{
 const tree=rec(rec(root["p:cSld"])["p:spTree"]);
 const found:Shape[]=[];
 for(const tag of ["p:sp","p:pic","p:graphicFrame"]){
  for(const value of arr(tree[tag])){
   const s=rec(value),nv=rec(s[tag==="p:sp"?"p:nvSpPr":tag==="p:pic"?"p:nvPicPr":"p:nvGraphicFramePr"]);
   const properties=rec(nv["p:nvPr"]),ph=rec(properties["p:ph"]),has="p:ph" in properties;
   if(placeholderOnly&&!has)continue;
   const kind=str(ph["@_type"])||"obj",idx=str(ph["@_idx"])||"0";
   if(["dt","sldNum","hdr"].includes(kind))continue;
   const body=rec(s["p:txBody"]);
   if(!has&&tag==="p:sp"&&!arr(body["a:p"]).some(p=>arr(rec(p)["a:r"]).length>0))continue;
   const role:LayoutSlot["role"]=["title","ctrTitle"].includes(kind)?"title":kind==="ftr"?"source":kind==="pic"||tag==="p:pic"?"image":kind==="body"||kind==="subTitle"||kind==="caption"||tag==="p:sp"&&!has?"body":"content";
   const xfrm=rec(rec(s["p:spPr"])["a:xfrm"]??s["p:xfrm"]);
   const off=rec(xfrm["a:off"]),ext=rec(xfrm["a:ext"]);
   const x=Number(off["@_x"])/w,y=Number(off["@_y"])/h,bw=Number(ext["@_cx"])/w,bh=Number(ext["@_cy"])/h;
   const box=[x,y,bw,bh].every(Number.isFinite)&&x>=0&&y>=0&&bw>.02&&bh>.015&&x+bw<=1.00001&&y+bh<=1.00001?{role,x,y,w:bw,h:bh}:null;
   found.push({role,idx,kind,box});
  }
 }
 return found;
}
function inherited(s:Shape,parents:Shape[]):LayoutSlot|null{
 const match=parents.find(p=>p.idx===s.idx&&p.kind===s.kind)??parents.find(p=>p.idx===s.idx&&p.role===s.role)??parents.find(p=>p.role===s.role);
 return s.box??(match?.box?{...match.box,role:s.role}:null);
}
export async function importPowerPointTemplates(bytes:ArrayBuffer,filename:string,license:string):Promise<{pack:TemplatePack;skipped:number}>{
 if(bytes.byteLength>45_000_000)throw Error("Fichier trop volumineux (45 Mo).");
 const zip=await JSZip.loadAsync(bytes);assertPowerPointArchiveBudget(zip);
 const main=rec((await read(zip,"ppt/presentation.xml"))["p:presentation"]);
 const size=rec(main["p:sldSz"]),w=Number(size["@_cx"]),h=Number(size["@_cy"]);
 if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error("Dimensions PowerPoint invalides.");
 const templates:LayoutTemplate[]=[];let skipped=0;
 const name=filename.replace(/\.(pptx|potx)$/i,"").slice(0,120)||"PowerPoint";
 const paths=Object.keys(zip.files).filter(p=>/^ppt\/(slideLayouts\/slideLayout|slides\/slide)\d+\.xml$/.test(p)).sort((a,b)=>a.localeCompare(b,"en",{numeric:true})).slice(0,200);
 for(const path of paths){
  const isLayout=path.includes("/slideLayouts/"),root=rec((await read(zip,path))[isLayout?"p:sldLayout":"p:sld"]);
  const layoutPath=isLayout?path:await partRel(zip,path,"slideLayout");
  const layout=layoutPath?rec((await read(zip,layoutPath))["p:sldLayout"]):{};
  const masterPath=layoutPath?await partRel(zip,layoutPath,"slideMaster"):undefined;
  const master=masterPath?rec((await read(zip,masterPath))["p:sldMaster"]):{};
  const masters=shapes(master,w,h,true);
  const layoutShapes=shapes(layout,w,h,true).map(s=>({...s,box:inherited(s,masters)}));
  const candidates=shapes(root,w,h,isLayout);
  const slots=candidates.map(s=>inherited(s,isLayout?masters:layoutShapes)).filter((s):s is LayoutSlot=>!!s);
  if(!isLayout&&!slots.some(s=>s.role==="title")){
    const top=slots.filter(s=>s.role==="body"&&s.y<.24&&s.w>.3).sort((a,b)=>a.y-b.y||b.w-a.w)[0];
    if(top)top.role="title";
  }
  // No sample text, assets, fonts, external relationships or scripts are stored.
  const label=str(rec(root["p:cSld"])["@_name"])||str(root["@_matchingName"])||path.split("/").pop()!.replace(".xml","");
  const raw={id:"ppt-"+path.split("/").pop()!.replace(".xml",""),name:label.slice(0,120),source:filename.slice(0,180),license:license.slice(0,180),slots};
  const parsed=templateSchema.safeParse(raw);
  if(!parsed.success||slots.length!==candidates.length||!slots.some(s=>s.role!=="source")){skipped++;continue;}
  const sig=JSON.stringify(slots.map(s=>[s.role,...[s.x,s.y,s.w,s.h].map(v=>Math.round(v*1000))]).sort());
  if(templates.some(t=>JSON.stringify(t.slots.map(s=>[s.role,...[s.x,s.y,s.w,s.h].map(v=>Math.round(v*1000))]).sort())===sig)){skipped++;continue;}
  templates.push(parsed.data);if(templates.length>=100)break;
 }
 if(!templates.length)throw Error("Aucune disposition compatible : choisissez un modèle avec des zones de contenu distinctes.");
 return {pack:packSchema.parse({name,templates}),skipped};
}
