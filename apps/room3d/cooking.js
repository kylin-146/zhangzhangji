export const INGREDIENTS=[['egg','鸡蛋'],['tomato','番茄'],['rice','米饭'],['mushroom','蘑菇'],['greens','青菜']];
export const SEASONINGS=[['salt','盐'],['pepper','胡椒'],['soy','酱油'],['sugar','糖']];
const names=new Map([...INGREDIENTS,...SEASONINGS]);
export function makeDish(ingredients,seasonings){
 const food=[...new Set(ingredients)].filter(id=>INGREDIENTS.some(([key])=>key===id));
 const spice=[...new Set(seasonings)].filter(id=>SEASONINGS.some(([key])=>key===id));
 if(!food.length)throw Error('先选至少一种食材');
 const selected=food.map(id=>names.get(id));
 const title=food.includes('tomato')&&food.includes('egg')?'番茄炒蛋':food.includes('rice')?`${selected.filter(v=>v!=='米饭').join('')}炒饭`:(selected.join('')+'小炒');
 const seasoning=spice.map(id=>names.get(id));
 return {ingredients:food,seasonings:spice,name:title,description:`${selected.join('、')}${seasoning.length?'，加'+seasoning.join('、'):'，原味'}炒制`,feedback:food.includes('tomato')&&food.includes('egg')?'番茄和鸡蛋炒得真香！':food.includes('rice')?'这份炒饭热乎乎的，真好吃！':food.includes('mushroom')?'蘑菇的香气好浓，我喜欢这道菜！':food.includes('greens')?'青菜炒得清爽，吃起来很舒服！':'这道菜热乎乎的，我喜欢！'};
}
export function cookingPanel(selection,stage='select'){
 const dish=stage==='select'?null:makeDish(selection.ingredients,selection.seasonings);
 const choices=(items,key)=>`<div class="h3-actions" aria-label="${key==='ingredients'?'食材':'调料'}">${items.map(([id,label])=>`<button data-action="cooking-toggle" data-kind="${key}" data-value="${id}" aria-pressed="${selection[key].includes(id)}" ${stage==='select'?'':'disabled'}>${label}</button>`).join('')}</div>`;
 const step={select:'第 1 步 / 4 · 选菜',cooking:'第 2 步 / 4 · 炒制中',cooked:'第 3 步 / 4 · 出锅',plated:'第 4 步 / 4 · 上桌',served:'已上桌'}[stage];
  return `<header><h2>${stage==='select'?'自由搭配做饭':dish.name}</h2><button data-action="cooking-close" aria-label="关闭做饭面板">×</button></header><p role="status" aria-live="polite">${step}</p>${stage==='select'?`<p>食材</p>${choices(INGREDIENTS,'ingredients')}<p>调料</p>${choices(SEASONINGS,'seasonings')}<div class="h3-actions"><button data-action="cooking-start" ${selection.ingredients.length?'':'disabled'}>下锅制作</button></div>`:`<p>${dish.description}</p><div class="h3-actions">${stage==='cooking'?'<p>小人正在炉灶前做菜，请稍候…</p>':stage==='cooked'?'<button data-action="cooking-plate">出锅装盘</button>':stage==='plated'?'<button data-action="cooking-serve">上桌</button>':stage==='served'?`<p>${dish.feedback}</p>`:''}</div>`}`;
}
