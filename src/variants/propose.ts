import type { SlideDocument, SlideElement } from "../domain/slide.ts";
import {BUILTIN_TEMPLATES,type LayoutTemplate} from "./templates.ts";

export interface ProposedVariant {
  name:string;
  description:string;
  document:SlideDocument;
  family?:string;
}
type Box={x:number;y:number;w:number;h:number};
type Role="title"|"body"|"image"|"source";
type Item={element:SlideElement;role:Role;order:number};
type Candidate={variant:ProposedVariant;score:number;signature:number[]};
const px=(v:unknown,fallback=0)=>typeof v==="number"&&Number.isFinite(v)?v:
  typeof v==="string"&&/^-?\d+(?:\.\d+)?(?:px)?$/.test(v.trim())?parseFloat(v):fallback;
const rect=(x:number,y:number,w:number,h:number):Box=>({x,y,w,h});
const round=(n:number)=>Math.round(n*10)/10;
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
const area=(b:Box)=>b.w*b.h;
const overlap=(a:Box,b:Box)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*
  Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
const boxOf=(e:SlideElement):Box=>rect(px(e.styles.left),px(e.styles.top),px(e.styles.width),px(e.styles.height));
const contentOf=(e:SlideElement)=>e.text??e.textRuns?.map(r=>r.text).join("")??"";
const isSource=(e:SlideElement)=>/^(sources?\s*:|références?\s*:|document de départ\s*:|source\s+de\s+l)/i.test(contentOf(e).trim())||/^(source|footer|pied de page)$/i.test(e.name??"");
const special=(e:SlideElement)=>Boolean(e.locked||e.parentId||e.groupId||e.linkFrom||e.linkTo||e.styles.transform||e.styles.rotate||e.styles.rotation||e.styles.zIndex);
const orderByPosition=(a:Item,b:Item)=>{const A=boxOf(a.element),B=boxOf(b.element);return Math.abs(A.y-B.y)<30?A.x-B.x||a.order-b.order:A.y-B.y||a.order-b.order};
const bodyText=(e:SlideElement)=>e.type==="text"&&contentOf(e).trim().length>0;
const imageItem=(e:SlideElement)=>e.type==="image"&&!!e.src;
function analyze(doc:SlideDocument){
  const roots=doc.elements.filter(e=>!e.hidden);
  const related=new Set<string>();
  for(const e of roots){if(e.parentId)related.add(e.parentId);if(e.linkFrom)related.add(e.linkFrom);if(e.linkTo)related.add(e.linkTo);}
  const movable=roots.filter(e=>!special(e)&&!related.has(e.id)&&(bodyText(e)||imageItem(e)));
  const text=movable.filter(bodyText).filter(e=>!isSource(e));
  // Size, position and explicit semantic names rather than first array entry.
  const title=text.map(e=>({e,score:(/^(titre|title|heading)$/i.test(e.name??"")?10000:0)+px(e.styles.fontSize,42)*3-
    Math.max(0,px(e.styles.top))/doc.canvas.height*140-(contentOf(e).length>210?200:0)}))
    .sort((a,b)=>b.score-a.score)[0]?.e;
  const items:Item[]=movable.map((element,order)=>({element,order,role:element.type==="image"?"image":isSource(element)?"source":element.id===title?.id?"title":"body"}));
  const movableIds=new Set(items.map(i=>i.element.id));
  const fixed=roots.filter(e=>!movableIds.has(e.id)&&!e.parentId);
  return {title:items.find(i=>i.role==="title"),texts:items.filter(i=>i.role==="body").sort(orderByPosition),
    images:items.filter(i=>i.role==="image").sort(orderByPosition),sources:items.filter(i=>i.role==="source").sort(orderByPosition),fixed,items};
}
function lines(text:string,width:number,font:number):number{
  // Conservative, platform-independent estimate; actual fonts may differ.
  const cap=Math.max(1,width/(font*.62));
  return text.split(/\r?\n/).reduce((sum,line)=>{
    let n=1,used=0;
    for(const word of line.split(/\s+/).filter(Boolean)){
      const len=Array.from(word).length;
      if(len>cap){if(used>0)n++;n+=Math.max(0,Math.ceil(len/cap)-1);used=len%cap||cap;}
      else if(used+1+len>cap&&used>0){n++;used=len;}else used+=len+(used?1:0);
    }
    return sum+n;
  },0);
}
function padOf(e:SlideElement){
  const raw=String(e.styles.padding??"0").trim().split(/\s+/).map(v=>px(v,0));
  const top=raw[0]??0,right=raw[1]??top,bottom=raw[2]??top,left=raw[3]??right;
  return {x:px(e.styles.paddingLeft,left)+px(e.styles.paddingRight,right),y:px(e.styles.paddingTop,top)+px(e.styles.paddingBottom,bottom)};
}
function fit(item:Item,b:Box,H:number,align:"left"|"center"|"right",titleScale:number):{style:SlideElement["styles"];quality:number}|null{
  if(b.w<1||b.h<1)return null;
  const e=item.element;
  const geometry={left:round(b.x)+"px",top:round(b.y)+"px",width:round(b.w)+"px",height:round(b.h)+"px"};
  if(item.role==="image"){
    const old=boxOf(e),ratio=old.w>0&&old.h>0?old.w/old.h:1.55;
    const occupancy=Math.min(b.w/(b.h*ratio),b.h*ratio/b.w);
    return {style:{...e.styles,...geometry,objectFit:"contain"},quality:clamp(occupancy,0,1)};
  }
  const scale=H/1080,source=item.role==="source",title=item.role==="title",padding=padOf(e);
  const border=2*Math.max(px(e.styles.borderWidth),parseFloat(String(e.styles.border??"0"))||0);
  const width=b.w-padding.x-border-5*scale,height=b.h-padding.y-border-5*scale;
  const original=px(e.styles.fontSize,title?64*scale:source?22*scale:38*scale);
  const min=Math.max(11,(source?18:title?32:25)*scale);
  const wanted=Math.max(min,Math.min((title?110:source?32:65)*scale,original*(title?titleScale:1.08)));
  const runSize=Math.max(0,...(e.textRuns??[]).map(r=>px(r.styles.fontSize,0)));
  const step=Math.max(1,2*scale);
  for(let size=wanted;size>=min-.1;size-=step){
    const effective=Math.max(size,runSize);
    const lineCount=lines(contentOf(e),width,effective);
    if(lineCount*effective*1.25>height||width<effective*2)continue;
    return {style:{...e.styles,...geometry,fontSize:round(size)+"px",lineHeight:"1.25",whiteSpace:"pre-wrap",
      overflowWrap:"anywhere",textAlign:title?align:(e.styles.textAlign??"left")},
      quality:clamp(size/wanted,0,1)};
  }
  return null;
}
function grid(items:Item[],b:Box,cols:number,gap:number,weighted=false):[Item,Box][]{
  if(!items.length)return [];
  cols=Math.min(cols,items.length);
  const rows=Math.ceil(items.length/cols);
  const rowItems=Array.from({length:rows},(_,i)=>items.slice(i*cols,(i+1)*cols));
  const weights=rowItems.map(row=>weighted?Math.max(...row.map(i=>i.role==="image"?1.5:Math.max(1,Math.sqrt(contentOf(i.element).length/55)))):1);
  const total=weights.reduce((a,b)=>a+b,0),usable=b.h-gap*(rows-1);
  let y=b.y;
  return rowItems.flatMap((row,i)=>{
    const h=usable*(weights[i]??1)/total,w=(b.w-gap*(row.length-1))/row.length;
    const result=row.map((item,k):[Item,Box]=>[item,rect(b.x+k*(w+gap),y,w,h)]);
    y+=h+gap;return result;
  });
}
type Recipe={name:string;family:string;header:"top"|"left"|"right"|"center"|"bottom";margin:number;headerFraction:number;
  mode:"grid"|"split"|"stack"|"focus";ratio:number;cols:number;flip:boolean;align:"left"|"center"|"right";gap:number};
function recipes():Recipe[]{
 const result:Recipe[]=[];
 const add=(name:string,family:string,header:Recipe["header"],mode:Recipe["mode"],ratio:number,cols:number,flip=false,align:Recipe["align"]="left",margin=.065,headerFraction=.21,gap=.022)=>{
   result.push({name,family,header,mode,ratio,cols,flip,align,margin,headerFraction,gap});
 };
 for(const [ratio,label] of [[.36,"36"],[.48,"48"],[.62,"62"]] as const){
   add("Texte à gauche "+label,"Texte et image","top","split",ratio,1);
   add("Figure à gauche "+label,"Texte et image","top","split",ratio,1,true);
   add("Bandeau visuel "+label,"Figure dominante","top","stack",ratio,2,true);
   add("Image en pied "+label,"Figure dominante","top","stack",ratio,2);
 }
 for(const cols of [1,2,3,4]){
   add("Grille "+cols+" colonnes","Grille","top","grid",.5,cols);
   add("Grille aérée "+cols,"Grille","top","grid",.5,cols,false,"center",.09,.24,.035);
   add("Grille en pied "+cols,"Grille","bottom","grid",.5,cols,false,"left",.065,.2);
 }
 for(const [ratio,label] of [[.38,"étroit"],[.5,"équilibré"],[.64,"ample"]] as const){
   add("Accent latéral "+label,"Éditorial","left","grid",.5,1,false,"left",.065,ratio);
   add("Titre à droite "+label,"Éditorial","right","grid",.5,1,false,"right",.065,ratio);
   add("Colonne de lecture "+label,"Éditorial","left","focus",.64,2,false,"left",.055,ratio);
   add("Contraste latéral "+label,"Éditorial","right","focus",.64,2,false,"left",.055,ratio);
 }
 for(const ratio of [.45,.6,.72]){
   add("Élément dominant "+Math.round(ratio*100),"Hiérarchie","top","focus",ratio,2);
   add("Élément dominant à droite "+Math.round(ratio*100),"Hiérarchie","top","focus",ratio,2,true);
 }
 for(const [fraction,name] of [[.32,"Titre haut"],[.44,"Titre central"],[.62,"Titre monumental"]] as const){
   add(name,"Couverture","center","grid",.5,2,false,"center",.09,fraction);
   add(name+" aligné","Couverture","center","grid",.5,1,false,"left",.075,fraction);
 }
 return result;
}
const library=recipes();
function candidate(doc:SlideDocument,profile:ReturnType<typeof analyze>,r:Recipe):Candidate|null{
  const {width:W,height:H}=doc.canvas,gap=H*r.gap,m=W*r.margin;
  let region=rect(m,H*.07,W-2*m,H*.86);
  const positions:[Item,Box][]=[];
  const sources=profile.sources;
  if(sources.length){
    const h=Math.min(region.h*.24,H*(.045+sources.length*.035));
    positions.push(...grid(sources,rect(region.x,region.y+region.h-h,region.w,h),1,gap*.3,true));
    region={...region,h:region.h-h-gap};
  }
  const {title,texts,images}=profile,all=[...texts,...images];
  if(title){
    const side=r.header==="left"||r.header==="right";
    if(!all.length){
      const h=region.h*r.headerFraction;
      const y=r.header==="bottom"?region.y+region.h-h:r.header==="center"?region.y+(region.h-h)/2:region.y;
      positions.push([title,rect(region.x,y,region.w,h)]);
    }else if(side){
      const w=region.w*r.headerFraction;
      positions.push([title,rect(r.header==="left"?region.x:region.x+region.w-w,region.y,w,region.h)]);
      region=rect(r.header==="left"?region.x+w+gap:region.x,region.y,region.w-w-gap,region.h);
    }else{
      const h=region.h*r.headerFraction;
      const bottom=r.header==="bottom";
      positions.push([title,rect(region.x,bottom?region.y+region.h-h:region.y,region.w,h)]);
      region=rect(region.x,bottom?region.y:region.y+h+gap,region.w,region.h-h-gap);
    }
  }
  if(all.length){
    if((r.mode==="split"||r.mode==="stack")&&texts.length&&images.length){
      const horiz=r.mode==="split";
      const size=(horiz?region.w:region.h)-gap,first=size*r.ratio,second=size-first;
      const A=horiz?rect(region.x,region.y,first,region.h):rect(region.x,region.y,region.w,first);
      const B=horiz?rect(region.x+first+gap,region.y,second,region.h):rect(region.x,region.y+first+gap,region.w,second);
      positions.push(...grid(texts,r.flip?B:A,horiz?1:r.cols,gap,true),
        ...grid(images,r.flip?A:B,horiz?1:Math.min(3,images.length),gap));
    }else if(r.mode==="focus"&&all.length>1){
      const primary=images[0]??texts[0]!;
      const remainder=all.filter(i=>i!==primary);
      const w=(region.w-gap)*r.ratio;
      const a=rect(r.flip?region.x+region.w-w:region.x,region.y,w,region.h);
      const b=rect(r.flip?region.x:region.x+w+gap,region.y,region.w-w-gap,region.h);
      positions.push([primary,a],...grid(remainder,b,1,gap,true));
    }else if(r.mode==="grid"){
      const ordered=[...all].sort(orderByPosition);
      positions.push(...grid(ordered,region,r.cols,gap,true));
    }else return null;
  }
  return finalize(doc,profile,positions,r.name,r.family,r.align,r.header==="center"?1.35:1.10);
}
function finalize(doc:SlideDocument,profile:ReturnType<typeof analyze>,positions:[Item,Box][],name:string,family:string,align:"left"|"center"|"right",titleScale:number,description="Agencement adaptatif ; thème et contenu conservés."):Candidate|null{
  const {width:W,height:H}=doc.canvas;
  if(positions.length!==profile.items.length||!positions.length)return null;
  // Fixed native objects (including diagrams and locked groups) are not moved.
  // Treat every substantial occupied rectangle as an obstacle; full-bleed background shapes are exempt.
  const fixed=profile.fixed.map(e=>({e,b:boxOf(e)})).filter(({e,b})=>!(e.type==="shape"&&!e.text&&b.x<=1&&b.y<=1&&b.w>=W-2&&b.h>=H-2));
  if(fixed.some(({b})=>b.w<=0||b.h<=0))return null;
  const out=structuredClone(doc),styles=new Map<string,SlideElement["styles"]>();
  let score=0;
  for(let i=0;i<positions.length;i++){
    const [item,b]=positions[i]!;
    if(b.x<0||b.y<0||b.x+b.w>W+.1||b.y+b.h>H+.1||b.w<=0||b.h<=0||
       fixed.some(f=>overlap(f.b,b)>1)||positions.slice(0,i).some(([,other])=>overlap(other,b)>1))return null;
    const f=fit(item,b,H,align,titleScale);
    if(!f)return null;
    styles.set(item.element.id,f.style);score+=f.quality;
  }
  out.elements=out.elements.map(e=>styles.has(e.id)?{...e,styles:styles.get(e.id)!}:e);
  // Keep the whole freeform document, theme, animation references and source identifiers intact.
  const signature=profile.items.flatMap(i=>{const b=boxOf(out.elements.find(e=>e.id===i.element.id)!);return [b.x/W,b.y/H,b.w/W,b.h/H];});
  const original=profile.items.flatMap(i=>{const b=boxOf(i.element);return[b.x/W,b.y/H,b.w/W,b.h/H]});
  const distance=(a:number[],b:number[])=>a.reduce((s,v,i)=>s+Math.abs(v-(b[i]??0)),0)/Math.max(1,a.length);
  if(distance(signature,original)<.015)return null;
  const occupied=positions.reduce((s,[,b])=>s+area(b),0)/(W*H);
  score=score/positions.length*.84+Math.min(.8,occupied)*.16;
  return {variant:{name,description,family,document:out},score,signature};
}
function templateCandidate(doc:SlideDocument,profile:ReturnType<typeof analyze>,template:LayoutTemplate):Candidate|null{
  const {width:W,height:H}=doc.canvas;
  const slots=template.slots.map(s=>({role:s.role,align:s.align,box:rect(s.x*W,s.y*H,s.w*W,s.h*H),items:[] as Item[]}));
  const assign=(items:Item[],roles:("title"|"body"|"image"|"source"|"content")[])=>{
    for(const item of items){
      const compatible=slots.filter(s=>roles.some(r=>r===s.role));
      if(!compatible.length)return false;
      const best=compatible.sort((a,b)=>
        (b.box.w*b.box.h/(b.items.length+1))-(a.box.w*a.box.h/(a.items.length+1)))[0]!;
      best.items.push(item);
    }
    return true;
  };
  if(profile.title&&!assign([profile.title],["title"]))return null;
  if(profile.sources.length&&!slots.some(s=>s.role==="source")){
    const bottom=Math.max(0,...slots.map(s=>s.box.y+s.box.h));
    const footerHeight=H-bottom-H*.014;
    if(footerHeight<H*.032)return null;
    slots.push({role:"source",align:undefined,box:rect(W*.05,bottom+H*.007,W*.90,footerHeight),items:[]});
  }
  if(!assign(profile.sources,["source"]))return null;
  if(!assign(profile.images,slots.some(s=>s.role==="image")?["image"]:["content"]))return null;
  if(!assign(profile.texts,slots.some(s=>s.role==="body")?["body"]:["content"]))return null;
  // Do not display empty decorative placeholders or example content.
  if(slots.some(s=>s.role==="image"&&!s.items.length))return null;
  const positions=slots.flatMap(s=>grid(s.items,s.box,1,H*.018,true));
  return finalize(doc,profile,positions,template.name,"Modèles importés",
    slots.find(s=>s.role==="title")?.align??"left",1.08,
    template.source+" ; "+template.license+" ; agencement uniquement.");
}
const distance=(a:number[],b:number[])=>a.reduce((s,v,i)=>s+Math.abs(v-(b[i]??0)),0)/Math.max(1,a.length);
/** Deterministic suggestions; unsupported slides deliberately return fewer (possibly zero). */
export function proposeGraphicVariants(current:SlideDocument,count:number=3,templates:LayoutTemplate[]=BUILTIN_TEMPLATES,templatesOnly=false):ProposedVariant[]{
  // Arbitrary authored HTML, SVG overlays and embedded web pages must not be blindly reflowed.
  if(current.webPage||current.mode==="freeform"||current.freeform?.html.trim())return [];
  // CSS can position native objects via selectors or transforms. Only a simple body background/color is safe.
  const css=current.freeform?.css.trim()??"";
  if(css&&!/^(?:(?:html\s*,\s*)?body\s*\{\s*(?:(?:background(?:-color)?|color)\s*:[^{};]+;?\s*)+\}\s*)+$/.test(css))return [];
  const profile=analyze(current);
  if(!profile.items.length||profile.items.length>30)return [];
  const remaining=[...(templatesOnly?[]:library.map(r=>candidate(current,profile,r))),...templates.slice(0,400).map(t=>templateCandidate(current,profile,t))].filter((v):v is Candidate=>v!==null)
    .sort((a,b)=>b.score-a.score||a.variant.name.localeCompare(b.variant.name,"fr"));
  const chosen:Candidate[]=[];
  const limit=clamp(Math.floor(count)||3,1,24);
  while(remaining.length&&chosen.length<limit){
    let best=-1,bestScore=-Infinity;
    remaining.forEach((v,i)=>{
      const diff=chosen.length?Math.min(...chosen.map(c=>distance(c.signature,v.signature))):1;
      if(diff<.035)return;
      const familyCount=chosen.filter(c=>c.variant.family===v.variant.family).length;
      const rank=v.score+Math.min(.25,diff)*.45-familyCount*.025;
      if(rank>bestScore){bestScore=rank;best=i;}
    });
    if(best<0)break;
    chosen.push(remaining.splice(best,1)[0]!);
  }
  return chosen.map(v=>v.variant);
}
