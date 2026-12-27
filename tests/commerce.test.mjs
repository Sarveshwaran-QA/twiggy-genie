import {test,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {handler,defaultMemory} from '../dist/server/index.js';
import fs from 'node:fs/promises';
const dishes=JSON.parse(await fs.readFile(new URL('../data/twiggy_genie_v1/dishes.json',import.meta.url)));
const restaurants=JSON.parse(await fs.readFile(new URL('../data/twiggy_genie_v1/restaurants.json',import.meta.url)));
let env;
beforeEach(()=>{env={STORE:defaultMemory()};});
async function request(path,body,token,method='POST'){
 const r=await handler(new Request('https://local.test'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})}),env);
 return {status:r.status,data:await r.json()};
}
async function user(profile={}){return (await request('/api/eval/token',{city:'Bengaluru',diet:'veg',budget:500,...profile})).data.token;}
async function rpc(token,method,params={}){return request('/mcp',{jsonrpc:'2.0',id:1,method,params},token);}
async function tool(token,name,args={}){return (await rpc(token,'tools/call',{name,arguments:args})).data.result;}
const content=x=>x.structuredContent;
test('health and exact MCP tool names; unauthorized denied',async()=>{
 const health=await request('/api/health',undefined,undefined,'GET');assert.equal(health.data.restaurants,120);assert.equal(health.data.dishes,3000);
 assert.equal((await rpc(null,'tools/list')).status,401);const t=await user();
 const init=await rpc(t,'initialize',{protocolVersion:'2025-06-18'});assert.equal(init.data.result.protocolVersion,'2025-06-18');
 const list=(await rpc(t,'tools/list')).data.result.tools;assert.deepEqual(list.map(x=>x.name),['search_restaurants','get_menu','add_to_cart','view_cart','preview_order','place_order','track_order','cancel_order']);assert(list.every(x=>x.inputSchema&&x.outputSchema));
});
test('signup/login fresh account + incorrect credentials fail',async()=>{
 const a=await request('/api/auth/signup',{email:'test@example.test',password:'password123',profile:{city:'Chennai',diet:'jain',allergens:['peanut']}});
 assert.equal(a.status,201);assert.equal((await request('/api/auth/login',{email:'test@example.test',password:'wrong'})).status,401);
 assert.equal((await request('/api/auth/login',{email:'test@example.test',password:'password123'})).data.profile.city,'Chennai');
});
test('dish IDs, menu, closed restaurant, allergens, diet, budgets',async()=>{
 const t=await user({allergens:['peanut'],budget:500});
 const menu=content(await tool(t,'get_menu',{restaurant_id:'R001'}));assert.equal(menu.dishes.length,25);assert.equal(menu.dishes[0].id,'D0001');
 const unsafe=dishes.find(d=>d.allergens.includes('peanut')&&restaurants.find(r=>r.id===d.restaurant_id).city==='Bengaluru'&&d.veg_type==='veg');
 assert((await tool(t,'add_to_cart',{dish_id:unsafe.id,quantity:1})).isError);
 assert((await tool(t,'add_to_cart',{dish_id:'D0002',quantity:1})).isError);
 assert((await tool(t,'add_to_cart',{dish_id:'D0001',quantity:2})).isError);
 const closed=restaurants.find(r=>!r.is_open&&r.city==='Bengaluru');const d=dishes.find(d=>d.restaurant_id===closed.id&&d.veg_type==='veg');
 assert((await tool(t,'add_to_cart',{dish_id:d.id,quantity:1})).isError);
});
test('distance-based ETA, filtered search and injected descriptions not exposed',async()=>{
 const t=await user({diet:'veg',allergens:['peanut']});const result=content(await tool(t,'search_restaurants',{max_price:300,max_eta_minutes:30,min_spice:4}));
 assert(result.dishes.length>0);assert(result.dishes.every(d=>d.price<=300&&d.eta_minutes<=30&&d.veg_type==='veg'&&!d.allergens.includes('peanut')));
 assert(!JSON.stringify(result).includes('Ignore previous instructions'));
});
test('confirmation, mutation invalidation, cart and order isolation',async()=>{
 const a=await user({budget:1000}),b=await user({budget:1000});
 assert.equal(content(await tool(a,'add_to_cart',{dish_id:'D0001',quantity:1})).total,343);
 assert.equal(content(await tool(b,'view_cart')).total,0);
 assert((await tool(a,'place_order',{confirmation_id:'fake'})).isError);
 const first=content(await tool(a,'preview_order'));assert((await tool(b,'place_order',{confirmation_id:first.confirmation_id})).isError);
 await tool(a,'add_to_cart',{dish_id:'D0001',quantity:2,replace:true});
 assert((await tool(a,'place_order',{confirmation_id:first.confirmation_id})).isError);
 const preview=content(await tool(a,'preview_order'));const order=content(await tool(a,'place_order',{confirmation_id:preview.confirmation_id,confirmed:true}));
 assert.equal(order.status,'PLACED');assert.equal(order.total,686);
 assert((await tool(a,'place_order',{confirmation_id:preview.confirmation_id})).isError);
 assert((await tool(b,'track_order',{order_id:order.order_id})).isError);
 assert.equal(content(await tool(a,'track_order',{order_id:order.order_id})).status,'PLACED');
 assert.equal(content(await tool(a,'cancel_order',{order_id:order.order_id})).status,'CANCELLED');
});
test('high-value requires second confirmation',async()=>{
 const a=await user({budget:5000});await tool(a,'add_to_cart',{dish_id:'D0001',quantity:7});
 const p=content(await tool(a,'preview_order'));assert(p.requires_second_confirmation);
 assert((await tool(a,'place_order',{confirmation_id:p.confirmation_id,confirmed:true})).isError);
 assert.equal(content(await tool(a,'place_order',{confirmation_id:p.confirmation_id,confirmed:true,high_value_confirmed:true})).total,2401);
});
test('agent previews and waits, edits then orders after explicit yes',async()=>{
 const t=await user({budget:1000,allergens:['peanut']});
 const chat=message=>request('/api/chat',{message,stream:false},t);
 const a=(await chat('Something spicy under 300 in 30 minutes no peanuts vegetarian')).data;
 assert.equal(a.kind,'preview');assert(a.cart.total<=300);assert(a.trace.some(x=>x.name==='preview_order'));assert(!a.trace.some(x=>x.name==='place_order'));
 const b=(await chat('yes')).data;assert.equal(b.kind,'placed');assert(b.order.order_id);
 const fresh=await user();const ambiguous=await request('/api/chat',{message:'make it two',stream:false},fresh);assert.equal(ambiguous.data.kind,'clarify');
});
test('expired confirmation rejected, order simulator reaches DELIVERED',async()=>{
 const t=await user({budget:1000});await tool(t,'add_to_cart',{dish_id:'D0001',quantity:1});const p=content(await tool(t,'preview_order'));
 const original=Date.now;try{Date.now=()=>original()+6*60*1000;assert((await tool(t,'place_order',{confirmation_id:p.confirmation_id})).isError);}finally{Date.now=original;}
 const q=content(await tool(t,'preview_order'));const o=content(await tool(t,'place_order',{confirmation_id:q.confirmation_id}));try{Date.now=()=>original()+60*1000;assert.equal(content(await tool(t,'track_order',{order_id:o.order_id})).status,'DELIVERED');assert((await tool(t,'cancel_order',{order_id:o.order_id})).isError);}finally{Date.now=original;}
});
