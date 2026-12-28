// Fills the Play listing text and the eight phone screenshots per language. Runs inside the
// logged-in browser session (Playwright run-code) on the Play Console page
// Store listings > Edit default listing. Expects http://127.0.0.1:8091 to serve play-todo.json
// (e.g. ["es","pt"]) and listings/<lang>.json; files staged as .playwright-mcp/up/<lang>/<lang>-phone-<TAG>-<n>-<shot>.png
// (copied from build/store-out/<lang>/play). Change TAG per release: Play shows a known file under its old name.
// Saves a draft per language; sending for review is a separate step (Next, Save, Publishing overview).
async (page) => {
  const map = {zh:'zh-CN',fr:'fr-FR',de:'de-DE',id:'id',ja:'ja-JP',kk:'kk',ko:'ko-KR',pt:'pt-BR',ru:'ru-RU',es:'es-ES',tr:'tr-TR',en:'en-US',ar:'ar',ur:'ur'};
  const TAG = 'v200';
  // A picture identical to one of an earlier release keeps its first tag in Play's library.
  // 2.0: only accounts is new; plan has been the same since 1.5, except in Arabic and Urdu.
  const REUSED = (lang, shot) => shot === 'accounts' ? null : shot === 'plan' && !['ar','ur'].includes(lang) ? 'v15' : 'v162';
  const shots = ['home','month','privacy','plan','event','breakdown','accounts','themes'];
  const todo = await (await page.request.get('http://127.0.0.1:8091/play-todo.json')).json();
  const out = {};
  const order = () => page.evaluate(() => [...document.querySelectorAll('button[aria-label^="Remove "]')].filter(e=>e.offsetParent).map(b=>b.getAttribute('aria-label').slice(7)).filter(n=>!/^icon|^feature/.test(n)));
  for (const l of todo) {
    const code = map[l];
    await page.reload(); await page.waitForTimeout(8000);
    const L = await (await page.request.get('http://127.0.0.1:8091/listings/'+l+'.json')).json();
    const cur = page.locator('button').filter({hasText:/ – [a-z]{2}(-[A-Z]{2})?\s*arrow_drop_down/}).first();
    if (!(await cur.innerText()).includes('– '+code+'\n')) {
      await cur.click(); await page.waitForTimeout(800);
      await page.locator('[role=menuitem], [role=option], [role=menuitemradio]').filter({hasText: new RegExp('– '+code+'(\\s|$)')}).first().click();
      await page.waitForTimeout(2000);
    }
    const vis = page.locator('input:not([type=file]):not([type=checkbox]):visible, textarea:visible');
    await vis.nth(0).fill(L.name); await vis.nth(1).fill(L.short); await vis.nth(2).fill(L.full);
    const nm = await vis.nth(0).inputValue();
    const files = shots.map((n,i)=>l+'-phone-'+TAG+'-'+(i+1)+'-'+n+'.png');
    const names = files.map((f,i)=>REUSED(l,shots[i]) ? f.replace(TAG, REUSED(l,shots[i])) : f);
    const add = page.locator('button:visible', {hasText:/Open asset library|Add assets/}).nth(2);
    await add.scrollIntoViewIfNeeded(); await add.click(); await page.waitForTimeout(2000);
    const box = n => page.locator('[role=checkbox][aria-label="'+n+'"]:visible').first();
    const clear = async () => { for (let i=0;i<20;i++) { const rm = page.locator('button:visible[aria-label^="Remove '+l+'-phone"]'); if (await rm.count()===0) break; await rm.first().click(); await page.waitForTimeout(600); } };
    // The library shows only the newest pictures; sending a known file again brings it up, not a copy.
    const missing = []; for (const n of names) if (!await box(n).count()) missing.push(n);
    if (missing.length) {
      await page.locator('input[type=file]').first().setInputFiles(missing.map(n=>'/Users/admin/dev/projects/moneyapp/.playwright-mcp/up/'+l+'/'+n));
      for (let i=0;i<40;i++) { await page.waitForTimeout(1500); let ok = 0; for (const n of names) ok += await box(n).count() ? 1 : 0; if (ok === 8) break; }
      await page.waitForTimeout(3000);
    }
    // uploads land in the slot in arrival order: clear, then tick in the wanted order and attach
    await clear();
    const none = page.locator('[aria-label$="deselect all"]:visible'); if (await none.count()) { await none.first().click(); await page.waitForTimeout(600); }
    for (const n of names) { await box(n).click(); await page.waitForTimeout(400); }
    await page.locator('button:visible[aria-label="Attach to listing"]').click();
    await page.waitForTimeout(3000);
    const got = await order(); if (got.filter(n=>n.startsWith(l+'-phone-')).join() !== names.join()) { out[l] = {WRONG: got}; return out; } // nothing saved
    out[l] = {lang: (await cur.innerText()).split('\n')[0], order: (await order()).map(n=>n.replace(/-phone-|\.png/g,' ').trim()).join(',')};
    await page.getByRole('button',{name:'Save as draft'}).click(); await page.waitForTimeout(6000);
    out[l].name = nm; out[l].saved = await page.evaluate(()=>document.body.innerText.match(/Your changes have been saved/)?.[0] || document.body.innerText.match(/[^\n]*(error|couldn)[^\n]*/i)?.[0]);
  }
  return out;
}
