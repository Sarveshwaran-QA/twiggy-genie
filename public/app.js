const $=id=>document.getElementById(id);
let session=localStorage.getItem('twiggyToken'),profile=null,cart=null,busy=false,signup=false,authMode=localStorage.getItem('twiggyMode')||'guest';
const allergies=['peanut','tree_nut','dairy','gluten','soy','egg','shellfish','fish','sesame'];
const label=a=>({tree_nut:'Tree nuts',peanut:'Peanuts'}[a]||a[0].toUpperCase()+a.slice(1));
const money=n=>'₹'+Number(n).toLocaleString('en-IN');
function el(tag,cls,text){const x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=text;return x;}
async function api(path,method='GET',body,auth=true){
 const r=await fetch(path,{method,headers:{...(auth&&session?{Authorization:'Bearer '+session}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const data=await r.json();if(!r.ok)throw new Error(data.error||'Request failed');return data;
}
function saveToken(data,mode='guest'){session=data.token;profile=data.profile;authMode=mode;localStorage.setItem('twiggyToken',session);localStorage.setItem('twiggyMode',mode);$('authButton').textContent=mode==='account'?'Sign out':'Sign in';}
async function guestSession(){saveToken(await api('/api/eval/token','POST',{city:'Bengaluru',diet:'veg',budget:500,allergens:[]},false));}
function getProfile(){return {city:$('city').value,address:$('address').value,diet:$('diet').value,budget:Number($('budget').value)||500,allergens:[...document.querySelectorAll('.chip.selected')].map(x=>x.dataset.allergen),lat:$('lat').value===''?null:Number($('lat').value),lng:$('lng').value===''?null:Number($('lng').value)};}
function showProfile(){if(!profile)return;for(const key of ['city','address','diet','budget','lat','lng'])$(key).value=profile[key]??'';for(const chip of document.querySelectorAll('.chip'))chip.classList.toggle('selected',profile.allergens.includes(chip.dataset.allergen));}
for(const a of allergies){const b=el('button','chip',label(a));b.type='button';b.dataset.allergen=a;b.onclick=()=>{b.classList.toggle('selected');b.setAttribute('aria-pressed',String(b.classList.contains('selected')));};$('allergens').append(b);}
$('city').onchange=()=>{$('lat').value='';$('lng').value='';$('address').value='';};
$('saveProfile').onclick=async()=>{try{profile=await api('/api/profile','PATCH',getProfile());showProfile();$('profileNotice').textContent='Preferences saved. Cart revalidated.';$('profileNotice').className='small success';await refresh();}catch(e){$('profileNotice').textContent=e.message;$('profileNotice').className='small error';}};
function scroll(){const c=$('chat');c.scrollTop=c.scrollHeight;}
function message(role,text){const wrap=el('div','message '+role);let body=wrap;if(role==='bot'){wrap.append(el('span','avatar','✦'));body=el('div','bot-content');wrap.append(body);}const bubble=el('div','bubble',text);body.append(bubble);$('chat').append(wrap);scroll();return {wrap,body,bubble};}
function addTrace(container,event){let box=container.querySelector('.trace-list');if(!box){box=el('div','trace-list');container.prepend(box);}if(event.type==='tool_start'){const d=el('details','trace-box');d.dataset.name=event.name;d.append(el('summary',null,'⚙ '+event.name+' · running'),el('pre',null,JSON.stringify(event.args,null,2)));box.append(d);}else{const list=[...box.querySelectorAll('details')].filter(x=>x.dataset.name===event.name);const d=list.at(-1);if(d){d.querySelector('summary').textContent=(event.error?'✕ ':'✓ ')+event.name+(event.error?' · rejected':' · '+event.ms+' ms');const result=event.error||JSON.stringify(event.result,null,2);d.querySelector('pre').textContent+=(event.error?'\nError: ':'\nResult: ')+result;}}scroll();}
function renderCart(data){cart=data;const target=$('cartItems');target.replaceChildren();$('count').textContent=data.items.reduce((sum,x)=>sum+x.quantity,0);$('total').textContent=money(data.total);$('eta').textContent=data.eta_minutes?data.eta_minutes+' min':'—';$('checkout').disabled=!data.items.length;
 if(!data.items.length){const empty=el('div','empty');empty.append(el('span',null,'🛍'),el('h3',null,'Nothing in your cart'),el('p',null,'Start a chat and Genie will find a meal for you.'));target.append(empty);return;}
 for(const item of data.items){const card=el('div','cart-item');card.append(el('h3',null,item.name),el('p',null,item.restaurant_name+' · '+item.veg_type+' · '+item.eta_minutes+' min'));const row=el('div','item-actions'),qty=el('div','quantity');
  const minus=el('button',null,'−'),plus=el('button',null,'+');minus.ariaLabel='Decrease '+item.name;plus.ariaLabel='Increase '+item.name;
  minus.onclick=()=>quantity(item,item.quantity-1);plus.onclick=()=>quantity(item,item.quantity+1);qty.append(minus,el('span',null,item.quantity),plus);row.append(qty,el('strong',null,money(item.subtotal)));card.append(row);target.append(card);}
}
async function quantity(item,n){try{const data=await api('/api/cart/'+item.id,'PATCH',{quantity:n});renderCart(data);message('bot','Cart updated. Review the order again before confirming.');}catch(e){message('bot',e.message);}}
async function refresh(){const [c,o]=await Promise.all([api('/api/cart'),api('/api/orders')]);renderCart(c);renderOrders(o.orders);}
const stages=['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED'];
let lastOrderStatuses=new Map();
function renderOrders(orders){const parent=$('orderList');parent.replaceChildren();if(!orders.length){parent.append(el('p','small','No active orders yet.'));return;}
 for(const order of orders.slice(0,3)){const card=el('div','order-card');card.append(el('strong',null,order.id+' · '+money(order.total)),el('p','status',order.status.replaceAll('_',' ')));
 const bar=el('div','progress');for(let i=0;i<stages.length;i++)bar.append(el('span',i<=stages.indexOf(order.status)?'active':''));
 card.append(bar,el('p','small',order.items.map(x=>x.quantity+' × '+x.name).join(', ')));
 if(!['OUT_FOR_DELIVERY','DELIVERED','CANCELLED'].includes(order.status)){const cancel=el('button','ghost','Cancel order');cancel.onclick=async()=>{if(confirm('Cancel this simulated order?')){try{await api('/api/orders/'+order.id+'/cancel','POST',{});await refresh();}catch(e){message('bot',e.message);}}};card.append(cancel);}
 parent.append(card);const prev=lastOrderStatuses.get(order.id);if(prev&&prev!==order.status)message('bot','Order '+order.id+' update: '+order.status.replaceAll('_',' ').toLowerCase()+'.');lastOrderStatuses.set(order.id,order.status);}
}
function optionCards(body,opts){for(const d of opts||[]){const c=el('div','option-card'),info=el('div');info.append(el('h3',null,d.name),el('p',null,d.restaurant_name+' · '+money(d.price)+' · '+d.eta_minutes+' min · '+d.rating+' ★'));const b=el('button',null,'Add');b.onclick=async()=>{try{renderCart(await api('/api/cart/add','POST',{dish_id:d.id,quantity:1}));message('bot','Added '+d.name+'. Review your cart when ready.');}catch(e){message('bot',e.message);}};c.append(info,b);body.append(c);}}
function confirmation(body,kind){const actions=el('div','confirm-actions'),y=el('button','primary','Yes, confirm'),n=el('button','secondary','Not now');y.onclick=()=>{actions.remove();send('yes');};n.onclick=()=>{actions.remove();send('no');};actions.append(y,n);body.append(actions);}
async function send(text=$('message').value.trim()){
 if(!text||busy||!session)return;busy=true;$('send').disabled=true;$('message').value='';$('welcome')?.remove();message('user',text);
 const bot=message('bot','Thinking…');let output='';
 try{
  const response=await fetch('/api/chat',{method:'POST',headers:{Authorization:'Bearer '+session,'Content-Type':'application/json'},body:JSON.stringify({message:text})});
  if(!response.ok)throw new Error((await response.json()).error||'Chat request failed');
  const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';
  while(true){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});let cut;
   while((cut=buffer.indexOf('\n\n'))>=0){const raw=buffer.slice(0,cut);buffer=buffer.slice(cut+2);if(!raw.startsWith('data: '))continue;const evt=JSON.parse(raw.slice(6));
    if(evt.type==='tool_start'||evt.type==='tool_result')addTrace(bot.body,evt);
    if(evt.type==='delta'){output+=evt.text;bot.bubble.textContent=output;scroll();}
    if(evt.type==='error')throw new Error(evt.message);
    if(evt.type==='done'){bot.bubble.textContent=evt.reply;renderCart(evt.cart);if(evt.kind==='preview'||(evt.kind==='high_value'&&evt.cart.total>2000))confirmation(bot.body,evt.kind);if(evt.options?.length&&evt.kind!=='refusal')optionCards(bot.body,evt.options.slice(1));await refresh();scroll();}
   }
  }
 }catch(e){bot.bubble.textContent=e.message;bot.bubble.classList.add('error');}
 finally{busy=false;$('send').disabled=false;$('message').focus();}
}
$('send').onclick=()=>send();$('message').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send();}};for(const b of document.querySelectorAll('[data-prompt]'))b.onclick=()=>send(b.dataset.prompt);
$('checkout').onclick=()=>send('checkout');$('clearCart').onclick=async()=>{try{renderCart(await api('/api/cart','DELETE'));message('bot','Cart cleared.');}catch(e){message('bot',e.message);}};
$('newChat').onclick=()=>{$('chat').replaceChildren();message('bot','What are you craving? Your saved profile and cart are still available.');};
$('copyMcp').onclick=async()=>{if(!session)return;const config={mcpServers:{twiggy:{url:location.origin+(location.hostname.endsWith('.chatgpt.site')?'/api/mcp':'/mcp'),headers:{Authorization:'Bearer '+session}}}};try{await navigator.clipboard.writeText(JSON.stringify(config,null,2));$('mcpNotice').textContent='Copied. Treat the token like a password.';}catch{$('mcpNotice').textContent='Clipboard unavailable. Use /api/eval/token to generate a fresh token.';}};
$('testMcp').onclick=async()=>{try{const path=location.hostname.endsWith('.chatgpt.site')?'/api/mcp':'/mcp';const result=await api(path,'POST',{jsonrpc:'2.0',id:1,method:'tools/list',params:{}});$('mcpNotice').textContent='Connected: '+result.result.tools.length+' authenticated MCP tools.';}catch(e){$('mcpNotice').textContent='MCP connection: '+e.message;}};
$('authButton').onclick=async()=>{if(authMode==='account'){localStorage.removeItem('twiggyToken');await guestSession();showProfile();await refresh();message('bot','Signed out. You are now in a separate guest session.');}else $('authDialog').showModal();};
$('closeDialog').onclick=()=>$('authDialog').close();$('guest').onclick=()=>$('authDialog').close();$('authToggle').onclick=()=>{signup=!signup;$('authTitle').textContent=signup?'Create an account':'Sign in';$('authSubmit').textContent=signup?'Create account':'Sign in';$('authToggle').textContent=signup?'Already have an account? Sign in':'Create an account';$('password').autocomplete=signup?'new-password':'current-password';};
$('authForm').onsubmit=async(e)=>{e.preventDefault();try{saveToken(await api('/api/auth/'+(signup?'signup':'login'),'POST',{email:$('email').value,password:$('password').value,profile:getProfile()},false),'account');$('password').value='';$('authDialog').close();showProfile();await refresh();message('bot','You are signed in. Your personal preferences and orders are ready.');}catch(e){$('authError').textContent=e.message;}};
$('voice').onclick=()=>{const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;if(!Speech){message('bot','Voice input is not available in this browser. Please type your request.');return;}const recognition=new Speech();recognition.lang='en-IN';recognition.onresult=e=>{$('message').value=e.results[0][0].transcript;};recognition.onerror=()=>message('bot','Voice input could not start. Check microphone permissions.');recognition.start();};
(async()=>{try{if(!session)await guestSession();else{try{profile=await api('/api/profile');}catch{await guestSession();}}$('authButton').textContent=authMode==='account'?'Sign out':'Sign in';showProfile();await refresh();const health=await api('/api/health','GET',undefined,false);$('serverStatus').textContent=health.agent==='LLM-assisted'?'LLM connected':'Genie online';setInterval(async()=>{if(session&&!busy)try{renderOrders((await api('/api/orders')).orders);}catch{}},4000);}catch(e){$('serverStatus').textContent='Cannot connect';message('bot','Could not connect to Genie: '+e.message);}})();
