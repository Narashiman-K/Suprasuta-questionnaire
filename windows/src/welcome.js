const $ = (i) => document.getElementById(i), w = window.welcome; let have = null, fresh = null;
const paint = () => {
  const own = $('have').checked, at = own ? have : fresh; $('haveAt').textContent = have ? have.path : ''; $('haveAt').className = 'where ' + (have?.learning ? 'good' : ''); if (have && !have.learning) $('haveAt').textContent = have.path + ' has no learning in it. Please choose another folder.';
  $('freshAt').textContent = fresh.path; $('freshName').textContent = fresh.learning ? 'Carry on with the learning found here' : 'Start new'; $('cloud').hidden = own ? !have?.synced : !fresh.synced; $('go').disabled = !at || (own && !have.learning); $('go').textContent = at?.learning ? 'Carry on' : 'Begin';
};
w.get().then((d) => { fresh = d.usual; if (d.now) { if (d.now.learning) have = d.now; } $(have ? 'have' : 'fresh').checked = true; $('startup').checked = d.startup; $('background').checked = d.background; $('startRow').hidden = d.store; paint(); });
for (const i of ['have', 'fresh']) $(i).onchange = paint;
$('pickHave').onclick = async () => { $('have').checked = true; const x = await w.pick(true); if (x) have = x; paint(); };
$('pickFresh').onclick = async () => { $('fresh').checked = true; const x = await w.pick(false); if (x) fresh = x; paint(); };
$('go').onclick = async () => { $('go').disabled = true; const why = await w.begin({ home: ($('have').checked ? have : fresh).path, startup: $('startup').checked, background: $('background').checked }); $('bad').hidden = !why; $('bad').textContent = why ?? ''; if (why) $('go').disabled = false; };
