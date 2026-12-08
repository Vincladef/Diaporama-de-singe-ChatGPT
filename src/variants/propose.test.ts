import test from "node:test";
import assert from "node:assert/strict";
import {createEmptySlideDocument,type SlideElement} from "../domain/slide.ts";
import {proposeGraphicVariants} from "./propose.ts";

const text=(id:string,t:string,x:number,y:number,w:number,h:number,size=42):SlideElement=>({id,type:"text",text:t,styles:{left:x,top:y,width:w,height:h,fontSize:size}});
const image=(id:string,x:number,y:number,w:number,h:number):SlideElement=>({id,type:"image",src:"https://example.org/"+id+".png",styles:{left:x,top:y,width:w,height:h,objectFit:"contain"}});
function fixture(){
 const doc=createEmptySlideDocument();
 doc.themeId="nuit";
 doc.elements=[text("body1","Un mécanisme de décision",100,360,760,140),image("figure1",1000,250,760,530),
   text("title","Deux conditions, un paramètre",100,90,1700,130,70),
   text("body2","Une deuxième observation",100,520,760,140),
   image("figure2",1100,800,550,180),text("source","Source : étude originale",100,1010,1600,40,22)];
 doc.animations=[{id:"reveal",targetElementId:"body2",order:0,trigger:"click",effect:"appear",durationMs:350}];
 doc.elements[0]!.textRuns=[{text:"Un mécanisme de décision",styles:{color:"#ff7777"}}];
 return doc;
}
function bounds(e:SlideElement){return [e.styles.left,e.styles.top,e.styles.width,e.styles.height].map(v=>parseFloat(String(v))) as [number,number,number,number];}
test("native suggestions are deterministic, diverse, editable and preserve semantic content",()=>{
 const doc=fixture(),before=structuredClone(doc),variants=proposeGraphicVariants(doc,12);
 assert.ok(variants.length>=4);
 assert.deepEqual(variants,proposeGraphicVariants(doc,12));
 assert.deepEqual(doc,before);
 assert.equal(new Set(variants.map(v=>JSON.stringify(v.document.elements.map(bounds)))).size,variants.length);
 assert.ok(new Set(variants.map(v=>v.family)).size>=2);
 for(const v of variants){
   assert.equal(v.document.themeId,"nuit");
   assert.deepEqual(v.document.animations,doc.animations);
   assert.deepEqual(v.document.elements.map(({styles,...e})=>e),doc.elements.map(({styles,...e})=>e));
   const b=v.document.elements.map(bounds);
   for(let i=0;i<b.length;i++){
     const [x,y,w,h]=b[i]!;
     assert.ok(x>=0&&y>=0&&w>0&&h>0&&x+w<=1920.2&&y+h<=1080.2);
     for(const [a,c,d,f] of b.slice(0,i)){
       assert.ok(Math.min(x+w,a+d)-Math.max(x,a)<=.2||Math.min(y+h,c+f)-Math.max(y,c)<=.2);
     }
   }
   assert.ok(v.document.elements.filter(e=>e.type==="image").every(e=>e.styles.objectFit==="contain"));
 }
});
test("arbitrary HTML and external web pages are not reflowed",()=>{
 const doc={...createEmptySlideDocument(),mode:"freeform" as const,freeform:{html:"<h1>Science</h1><svg></svg>",css:"h1{font-size:110px}"}};
 const before=structuredClone(doc);
 assert.deepEqual(proposeGraphicVariants(doc),[]);
 assert.deepEqual(doc,before);
 const native=fixture();native.mode="hybrid";native.freeform={html:"<svg></svg>",css:""};
 assert.deepEqual(proposeGraphicVariants(native),[]);
});
test("locked elements and grouped children never change",()=>{
 const doc=fixture();
 doc.elements.push({...text("fixed","Note fixe",5,5,60,35,18),locked:true},
   {id:"group",type:"group",styles:{left:0,top:60,width:50,height:50}},
   {...text("child","x",0,0,20,20,18),parentId:"group"});
 const variants=proposeGraphicVariants(doc,12);
 assert.ok(variants.length>0);
 for(const v of variants)for(const id of ["fixed","group","child"]){
   assert.deepEqual(v.document.elements.find(e=>e.id===id),doc.elements.find(e=>e.id===id));
 }
});
test("unreadable dense content is not squeezed into tiny typography",()=>{
 const doc=createEmptySlideDocument();
 doc.elements=[text("title","Titre",100,100,1700,100,64),text("dense","Long texte ".repeat(12000),100,220,1700,800,42)];
 assert.equal(proposeGraphicVariants(doc,12).length,0);
});
test("simple hybrid background is kept and empty slides yield no proposals",()=>{
 const doc=fixture();doc.mode="hybrid";doc.freeform={html:"",css:"body{background:#101E29;}"};
 const variants=proposeGraphicVariants(doc,12);assert.ok(variants.length>0);
 assert.ok(variants.every(v=>v.document.freeform?.css===doc.freeform?.css));
 assert.deepEqual(proposeGraphicVariants(createEmptySlideDocument()),[]);
});
