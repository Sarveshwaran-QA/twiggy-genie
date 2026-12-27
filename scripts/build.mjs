import fs from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const read=p=>fs.readFile(new URL(p,root),'utf8');
const [restaurants,dishes,html,css,js,core,worker]=await Promise.all([
  read('data/twiggy_genie_v1/restaurants.json'),read('data/twiggy_genie_v1/dishes.json'),read('public/index.html'),read('public/style.css'),read('public/app.js'),read('src/core.mjs'),read('src/worker.mjs')
]);
await fs.mkdir(new URL('dist/server/',root),{recursive:true});
await fs.mkdir(new URL('dist/.openai/',root),{recursive:true});
const assets={html,css,js};
const code='const RESTAURANTS='+JSON.stringify(JSON.parse(restaurants))+';\nconst DISHES='+JSON.stringify(JSON.parse(dishes))+';\nconst ASSETS='+JSON.stringify(assets)+';\n'+core+'\n'+worker;
await fs.writeFile(new URL('dist/server/index.js',root),code);
await fs.copyFile(new URL('.openai/hosting.json',root),new URL('dist/.openai/hosting.json',root));
await fs.cp(new URL('drizzle/',root),new URL('dist/drizzle/',root),{recursive:true});
console.log('Built worker: '+code.length+' bytes; '+JSON.parse(restaurants).length+' restaurants; '+JSON.parse(dishes).length+' dishes');
