import {z} from "zod";

export const slotSchema=z.object({
  role:z.enum(["title","body","image","content","source"]),
  x:z.number().min(0).max(1),y:z.number().min(0).max(1),
  w:z.number().positive().max(1),h:z.number().positive().max(1),
  align:z.enum(["left","center","right"]).optional(),
}).strict().refine(s=>s.x+s.w<=1.00001&&s.y+s.h<=1.00001,"slot_outside_canvas");
export const templateSchema=z.object({
  id:z.string().min(1).max(120),name:z.string().min(1).max(120),
  source:z.string().min(1).max(180),url:z.string().url().refine(s=>s.startsWith("https://")).optional(),
  license:z.string().max(180),slots:z.array(slotSchema).min(1).max(30),
}).strict().refine(t=>t.slots.every((a,i)=>t.slots.slice(0,i).every(b=>
  Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)<.001||
  Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)<.001)),"overlapping_slots");
export const packSchema=z.object({name:z.string().trim().min(1).max(120),templates:z.array(templateSchema).min(1).max(100)}).strict();
export type LayoutTemplate=z.infer<typeof templateSchema>;
export type LayoutSlot=z.infer<typeof slotSchema>;
export type TemplatePack=z.infer<typeof packSchema>;
const slot=(role:LayoutSlot["role"],x:number,y:number,w:number,h:number,align?:LayoutSlot["align"]):LayoutSlot=>({role,x,y,w,h,...(align?{align}:{})});
const t=(id:string,name:string,slots:LayoutSlot[]):LayoutTemplate=>({
 id:"slidev-"+id,name,source:"Slidev — adaptation géométrique",url:"https://github.com/slidevjs/slidev/blob/main/packages/client/layouts/"+id+".vue",license:"MIT (code source Slidev) ; adaptation locale, aucun média repris",slots,
});
// Adapted from the public Slidev Vue layouts; no Vue code, external fonts or image assets executed.
export const BUILTIN_TEMPLATES:LayoutTemplate[]=[
 t("image-right","Slidev : image à droite",[slot("title",.06,.08,.42,.18),slot("body",.06,.30,.42,.58),slot("image",.52,.04,.45,.90)]),
 t("image-left","Slidev : image à gauche",[slot("image",.03,.04,.45,.90),slot("title",.52,.08,.42,.18),slot("body",.52,.30,.42,.58)]),
 t("two-cols","Slidev : deux colonnes",[slot("title",.05,.08,.43,.20),slot("content",.05,.31,.43,.61),slot("content",.52,.08,.43,.84)]),
 t("two-cols-header","Slidev : deux colonnes et en-tête",[slot("title",.05,.06,.90,.17),slot("content",.05,.28,.43,.57),slot("content",.52,.28,.43,.57),slot("source",.05,.88,.90,.075)]),
 t("center","Slidev : composition centrée",[slot("title",.15,.24,.70,.23,"center"),slot("body",.18,.51,.64,.30,"center")]),
 t("cover","Slidev : couverture",[slot("title",.07,.27,.86,.31),slot("body",.07,.63,.74,.24)]),
];
