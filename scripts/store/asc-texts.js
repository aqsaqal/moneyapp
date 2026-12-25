// Creates the App Store version named in todo-version.json (e.g. "1.5") if it is missing, and fills
// description, keywords, What's New, name and subtitle in every locale from listings/<lang>.json.
// Same setup as asc-shots.js: Playwright run-code on the signed-in ASC tab, http://127.0.0.1:8091.
// Does not attach a build and submits nothing.
async (page) => {
  const H = {Accept:'application/json','Content-Type':'application/json','X-CSRF-ITC':'[asc-ui]'};
  const B = 'https://appstoreconnect.apple.com/iris/v1/', L = 'http://127.0.0.1:8091/', APP = '6780137104';
  const map = {'en-US':'en','es-ES':'es','es-MX':'es','pt-BR':'pt','fr-FR':'fr','de-DE':'de','tr':'tr','id':'id','ru':'ru','ja':'ja','ko':'ko','zh-Hans':'zh','ar-SA':'ar','ur-PK':'ur'};
  const call = async (method, p, data) => {
    const r = await page.request.fetch(B+p,{method,headers:H,...(data?{data}:{})});
    if (r.status()>=300) throw new Error(method+' '+p+' '+r.status()+' '+(await r.text()).slice(0,400));
    return r.status()===204 ? null : r.json();
  };
  const name = await (await page.request.get(L+'todo-version.json')).json();
  let v = (await call('GET','apps/'+APP+'/appStoreVersions?limit=5')).data.find(x=>x.attributes.versionString===name);
  // A version withdrawn from review is renamed: Apple allows one open version at a time.
  if (!v) {
    const open = (await call('GET','apps/'+APP+'/appStoreVersions?limit=5')).data.find(x=>x.attributes.appStoreState==='DEVELOPER_REJECTED');
    if (open) v = (await call('PATCH','appStoreVersions/'+open.id,{data:{type:'appStoreVersions',id:open.id,attributes:{versionString:name}}})).data;
  }
  if (!v) v = (await call('POST','appStoreVersions',{data:{type:'appStoreVersions',attributes:{platform:'IOS',versionString:name},relationships:{app:{data:{type:'apps',id:APP}}}}})).data;
  const OPEN = ['PREPARE_FOR_SUBMISSION','DEVELOPER_REJECTED'];
  if (!OPEN.includes(v.attributes.appStoreState)) return 'version '+name+' is '+v.attributes.appStoreState;
  const out = {version:v.id};
  const texts = {}; for (const l of new Set(Object.values(map))) texts[l] = await (await page.request.get(L+'listings/'+l+'.json')).json();
  let locs = (await call('GET','appStoreVersions/'+v.id+'/appStoreVersionLocalizations?limit=50')).data;
  for (const l of Object.keys(map).filter(l=>!locs.some(x=>x.attributes.locale===l))) {
    try { await call('POST','appStoreVersionLocalizations',{data:{type:'appStoreVersionLocalizations',attributes:{locale:l},relationships:{appStoreVersion:{data:{type:'appStoreVersions',id:v.id}}}}}); out['added '+l] = true; }
    catch (e) { out['added '+l] = String(e.message); }
  }
  locs = (await call('GET','appStoreVersions/'+v.id+'/appStoreVersionLocalizations?limit=50')).data;
  for (const x of locs) {
    const T = texts[map[x.attributes.locale]]; if (!T) { out[x.attributes.locale] = 'no text'; continue; }
    await call('PATCH','appStoreVersionLocalizations/'+x.id,{data:{type:'appStoreVersionLocalizations',id:x.id,attributes:{description:T.full,keywords:T.keywords,whatsNew:T.whatsNew}}});
    out[x.attributes.locale] = 'text';
  }
  const infos = (await call('GET','apps/'+APP+'/appInfos?limit=5')).data;
  const info = infos.find(x=>OPEN.includes(x.attributes.appStoreState));
  if (!info) { out.info = infos.map(x=>x.attributes.appStoreState); return out; }
  for (const x of (await call('GET','appInfos/'+info.id+'/appInfoLocalizations?limit=50')).data) {
    const T = texts[map[x.attributes.locale]]; if (!T) continue;
    await call('PATCH','appInfoLocalizations/'+x.id,{data:{type:'appInfoLocalizations',id:x.id,attributes:{name:T.name,subtitle:T.subtitle}}});
    out[x.attributes.locale] += ' + name';
  }
  return out;
}
