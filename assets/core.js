/* =========================================================
   Cabinet impérial — socle commun
   Données : une seule clé localStorage « cabinet.v1 » (préfixée : en file://,
   Edge partage le stockage entre tous les fichiers locaux).
   Écouteurs délégués sur document (robustes aux réécritures du DOM).
   ========================================================= */
var C = window.C = { mods: {} };
(function () {
  var d = document, html = d.documentElement;
  var KEY = 'cabinet.v1';
  var THEMES = ['dark', 'sepia', 'light'], NOMS_THEMES = { dark: 'Sombre', sepia: 'Sépia', light: 'Clair' };
  var FONTS = ['Garamond', 'Palatino', 'Constantia', 'Georgia', 'Lisible', 'Grande taille'];

  /* ---------- Stockage ---------- */
  function fresh() {
    return {
      v: 1, events: [], tasks: [], mvts: [], factures: [], annonces: [], budgets: {}, compare: [], notified: {}, epargne: [], lieux: [], sorties: [], journal: [],
      params: {
        solde: null, soldeDate: '', reduce: 'non', ville: '',
        dispoDebut: '08:00', dispoFin: '22:00', blocs: '12:00-13:00, 19:00-20:00', lourdApres: '20:00',
        gsmDetail: 'neutre', gsmJeton: '',
        catsDep: 'Logement, Alimentation, Transport, Santé, Assurances, Énergie, Télécom, Loisirs, Habillement, Impôts, Cadeaux, Divers',
        catsRev: 'Salaire, Pension, Allocations, Ventes, Remboursements, Divers'
      },
      lastBackup: null, lastVisitAff: null
    };
  }
  C.fresh = fresh;
  C.load = function (txt) { // texte JSON → base complète, ou null si invalide
    try {
      var o = JSON.parse(txt), f = fresh();
      if (!o || o.v !== 1) return null;
      for (var k in f) if (o[k] === undefined) o[k] = f[k];
      for (k in f.params) if (o.params[k] === undefined) o.params[k] = f.params[k];
      return o;
    } catch (e) { return null; }
  };
  C.db = (function () { try { return C.load(localStorage.getItem(KEY)) || fresh(); } catch (e) { return fresh(); } })();
  C.save = function () {
    try { localStorage.setItem(KEY, JSON.stringify(C.db)); }
    catch (e) { alert('Enregistrement impossible (stockage du navigateur plein ou bloqué).\nFaites tout de suite une sauvegarde depuis Paramètres.'); }
  };
  C.commit = function () { C.save(); C.render(); };
  function pref(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

  /* ---------- Outils ---------- */
  C.uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  C.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  };
  C.$ = function (sel, root) { return (root || d).querySelector(sel); };
  C.$$ = function (sel, root) { return [].slice.call((root || d).querySelectorAll(sel)); };

  // Montants en centimes entiers : jamais de flottants dans les calculs.
  C.parseMoney = function (s) {
    if (s == null) return null;
    s = String(s).replace(/[€\s  ]/g, '');
    if (!s) return null;
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,56
    else s = s.replace(/,/g, '');                                          // 1,234.56
    var n = Number(s);
    return isFinite(n) ? Math.round(n * 100) : NaN;
  };
  C.fmt = function (c) {
    return c == null ? 'non renseigné' : (c / 100).toLocaleString('fr-BE', { style: 'currency', currency: 'EUR' });
  };
  C.moneyIn = function (c) { return c == null ? '' : (c / 100).toFixed(2).replace('.', ','); };

  C.ymd = function (dt) { return dt.getFullYear() + '-' + ('0' + (dt.getMonth() + 1)).slice(-2) + '-' + ('0' + dt.getDate()).slice(-2); };
  C.d = function (s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +(p[2] || 1)); };
  C.today = function () { return C.ymd(new Date()); };
  C.addDays = function (s, n) { var x = C.d(s); x.setDate(x.getDate() + n); return C.ymd(x); };
  C.diffDays = function (a, b) { return Math.round((C.d(b) - C.d(a)) / 864e5); };
  C.isoWeek = function (dt) {
    var x = new Date(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate()));
    var j = x.getUTCDay() || 7;
    x.setUTCDate(x.getUTCDate() + 4 - j);
    return Math.ceil(((x - Date.UTC(x.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
  };
  C.dateLong = function (s) { return C.d(s).toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };
  C.dateCourt = function (s) { return s ? C.d(s).toLocaleDateString('fr-BE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—'; };
  C.median = function (a) {
    if (!a.length) return null;
    a = a.slice().sort(function (x, y) { return x - y; });
    var m = a.length >> 1;
    return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2);
  };
  /* ---------- Géographie hors ligne (table GeoNames, assets/cp-be.js) ---------- */
  var GEO = null;
  function norm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function geoIndex() {
    if (GEO) return GEO;
    GEO = { cp: {}, nom: {} };
    (C.CP_BE || '').split('\n').forEach(function (l) {
      var p = l.split('|'), o = { cp: p[0], nom: p[1], lat: +p[2], lon: +p[3] }, k = norm(o.nom);
      (GEO.cp[o.cp] = GEO.cp[o.cp] || []).push(o);
      if (!GEO.nom[k]) GEO.nom[k] = o;
    });
    return GEO;
  }
  C.geo = function (cp, ville) { // → {cp, nom, lat, lon} ou null ; jamais de position devinée
    var g = geoIndex(), l = g.cp[String(cp || '').trim()], v = norm(ville);
    if (l) return (v && l.find(function (o) { return norm(o.nom) === v; })) || l[0]; // shortcut: code à plusieurs localités sans ville reconnue → 1re localité du code
    return (v && g.nom[v]) || null;
  };
  C.geoTexte = function (s) { // « 5000 », « Namur » ou « 5000 Namur »
    var m = String(s || '').match(/\b\d{4}\b/);
    return C.geo(m ? m[0] : '', String(s || '').replace(m ? m[0] : '', ''));
  };
  C.km = function (a, b) { // distance à vol d'oiseau (haversine)
    var r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 6371 * 2 * Math.asin(Math.sqrt(h));
  };
  C.list = function (s) { return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); };
  C.download = function (nom, contenu, type) {
    var url = URL.createObjectURL(new Blob([contenu], { type: type }));
    var a = d.createElement('a');
    a.href = url; a.download = nom; d.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  };
  C.toast = function (msg, ms) {
    var t = d.createElement('div');
    t.textContent = msg;
    C.$('#toast').appendChild(t);
    setTimeout(function () { t.remove(); }, ms || 6000);
  };

  /* ---------- Formulaire générique dans <dialog> ----------
     champs : [{k, l (libellé), t (text|date|time|number|money|select|textarea|check|url|month), o (options), req, aide}] */
  C.form = function (o) {
    var dlg = C.$('#dlg'), f = C.$('#dlg-form'), v = o.val || {};
    var h = '<h2>' + C.esc(o.titre) + '</h2>';
    if (o.intro) h += '<div class="avert">' + o.intro + '</div>';
    o.champs.forEach(function (c, i) {
      var id = 'fd' + i, val = v[c.k], req = c.req ? ' required' : '', input;
      if (c.t === 'select') {
        input = '<select id="' + id + '"' + req + '>' + c.o.map(function (op) {
          var ov = Array.isArray(op) ? op[0] : op, ol = Array.isArray(op) ? op[1] : op;
          return '<option value="' + C.esc(ov) + '"' + (String(val) === String(ov) ? ' selected' : '') + '>' + C.esc(ol) + '</option>';
        }).join('') + '</select>';
      } else if (c.t === 'textarea') {
        input = '<textarea id="' + id + '" rows="3">' + C.esc(val) + '</textarea>';
      } else if (c.t === 'check') {
        input = '<span><input type="checkbox" id="' + id + '"' + (val ? ' checked' : '') + '> oui</span>';
      } else if (c.t === 'money') {
        input = '<input id="' + id + '" inputmode="decimal" placeholder="ex. 12,50" value="' + C.esc(C.moneyIn(val)) + '"' + req + '>';
      } else {
        input = '<input id="' + id + '" type="' + (c.t || 'text') + '"' + (c.t === 'number' ? ' step="any"' : '') + ' value="' + C.esc(val == null ? '' : val) + '"' + req + '>';
      }
      h += '<div class="f"><label for="' + id + '">' + C.esc(c.l) + (c.req ? ' *' : '') + '</label>' + input +
        (c.aide ? '<small>' + C.esc(c.aide) + '</small>' : '') + '</div>';
    });
    h += '<div class="row"><button class="b" type="submit">Enregistrer</button>' +
      '<button class="b b2" type="button" data-x="annuler">Annuler</button><span class="spacer"></span>' +
      (o.suppr ? '<button class="b b2" type="button" data-x="suppr">Supprimer</button>' : '') + '</div>';
    f.innerHTML = h;
    f.onsubmit = function (e) {
      e.preventDefault();
      var out = {};
      for (var i = 0; i < o.champs.length; i++) {
        var c = o.champs[i], el = C.$('#fd' + i), x;
        if (c.t === 'check') x = el.checked;
        else if (c.t === 'money') {
          x = C.parseMoney(el.value);
          if (Number.isNaN(x)) { alert('Montant illisible : « ' + el.value + ' » (' + c.l + ')'); el.focus(); return; }
        } else if (c.t === 'number') x = el.value === '' ? null : Number(el.value);
        else x = el.value.trim();
        out[c.k] = x;
      }
      dlg.close();
      o.ok(out);
    };
    f.onclick = function (e) {
      var x = e.target.getAttribute('data-x');
      if (x === 'annuler') dlg.close();
      if (x === 'suppr' && confirm('Supprimer définitivement cet élément ?')) { dlg.close(); o.suppr(); }
    };
    dlg.showModal();
    // avec une introduction (ex. détail du coût), focus sur le titre : sinon Safari fait défiler jusqu'au premier champ et la cache
    var first = o.intro ? f.querySelector('h2') : f.querySelector('input, select, textarea');
    if (o.intro) first.tabIndex = -1;
    if (first) first.focus();
  };

  /* ---------- Onglets ---------- */
  var TABS = ['accueil', 'agenda', 'temps', 'finances', 'affaires', 'comparateur', 'lieux', 'alertes', 'parametres'];
  C.tab = 'accueil';
  C.render = function () {
    var m = C.mods[C.tab], el = d.getElementById(C.tab);
    if (!m || !el) return;
    // le rendu remplace le HTML : on rend le focus clavier à l'élément équivalent (mêmes data-* / id)
    var a = d.activeElement, sig = null;
    if (a && a !== el && el.contains(a)) {
      sig = [].slice.call(a.attributes).filter(function (x) { return /^(data-|id$)/.test(x.name); })
        .map(function (x) { return '[' + x.name + '="' + CSS.escape(x.value) + '"]'; }).join('');
    }
    m.render(el);
    if (sig !== null) { var n = sig && el.querySelector(sig); (n || el).focus(); }
  };
  C.go = function (id, focus) {
    if (TABS.indexOf(id) < 0) id = 'accueil';
    if (C.tab !== id && C.mods[C.tab] && C.mods[C.tab].leave) C.mods[C.tab].leave();
    C.tab = id;
    TABS.forEach(function (t) {
      var b = d.getElementById('t-' + t), on = t === id;
      b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1;
      d.getElementById(t).hidden = !on;
    });
    C.render();
    var tl = d.getElementById('tabs'), ta = d.getElementById('t-' + id); // sur mobile, l'onglet actif reste visible dans la barre qui défile
    if (tl && tl.scrollWidth > tl.clientWidth) tl.scrollLeft = ta.offsetLeft - tl.offsetLeft - (tl.clientWidth - ta.offsetWidth) / 2;
    if (location.hash.slice(1) !== id) history.replaceState(null, '', '#' + id);
    if (focus) d.getElementById(id).focus();
  };
  d.addEventListener('click', function (e) {
    var tab = e.target.closest('[role="tab"]');
    if (tab) { C.go(tab.getAttribute('aria-controls')); return; }
    var lien = e.target.closest('a[href^="#"]');
    var cible = lien && lien.getAttribute('href').slice(1);
    if (TABS.indexOf(cible) >= 0) { e.preventDefault(); C.go(cible, true); }
  });
  d.addEventListener('keydown', function (e) {
    var tab = e.target.closest && e.target.closest('[role="tab"]');
    if (!tab) return;
    var i = TABS.indexOf(tab.getAttribute('aria-controls'));
    var j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (j === undefined) return;
    e.preventDefault();
    j = (j + TABS.length) % TABS.length;
    C.go(TABS[j]);
    d.getElementById('t-' + TABS[j]).focus();
  });
  addEventListener('hashchange', function () { C.go(location.hash.slice(1), true); });

  /* ---------- Barre d'outils ---------- */
  function refreshToolbar() {
    var t = html.getAttribute('data-theme'), suiv = THEMES[(THEMES.indexOf(t) + 1) % THEMES.length];
    C.$$('.tb-theme').forEach(function (b) { b.title = 'Thème : ' + (NOMS_THEMES[t] || 'Sombre') + ' (cliquer pour passer en ' + NOMS_THEMES[suiv] + ')'; });
    var f = +(html.getAttribute('data-font') || 0) % FONTS.length;
    C.$$('.tb-font').forEach(function (b) { b.title = 'Police : ' + FONTS[f] + ' (cliquer pour changer)'; });
  }
  C.THEMES = THEMES; C.NOMS_THEMES = NOMS_THEMES;
  C.setTheme = function (t) { html.setAttribute('data-theme', t); pref('theme', t); refreshToolbar(); };
  C.setFont = function (f) { html.setAttribute('data-font', f); pref('cabinet.font', f); refreshToolbar(); };
  C.FONTS = FONTS;
  d.addEventListener('click', function (e) {
    var b = e.target.closest('[data-action]');
    if (!b) return;
    var a = b.getAttribute('data-action');
    if (a === 'theme') { C.setTheme(THEMES[(THEMES.indexOf(html.getAttribute('data-theme')) + 1) % THEMES.length]); C.render(); }
    else if (a === 'font') { C.setFont((+(html.getAttribute('data-font') || 0) + 1) % FONTS.length); C.render(); }
  });

  /* ---------- Réduire les animations (décision D3) ---------- */
  var mq = matchMedia('(prefers-reduced-motion: reduce)');
  C.applyCalme = function () {
    var p = C.db.params.reduce;
    C.calme = p === 'oui' || (p === 'systeme' && mq.matches);
    html.toggleAttribute('data-calme', C.calme);
  };
  if (mq.addEventListener) mq.addEventListener('change', C.applyCalme);

  /* ---------- Motifs flottants : architecture victorienne, néogothique, Napoléon III ----------
     Calque fixe derrière le contenu, opacité réglée par thème (--motif-op) : contraste vérifié dans tests.html. */
  var MOTIFS = {
    ogive: '<path d="M20 96V46Q20 12 50 4Q80 12 80 46V96Z"/><path d="M50 96V40"/><path d="M27 96V58Q27 38 38.5 33Q50 38 50 58M50 58Q50 38 61.5 33Q73 38 73 58V96"/><circle cx="50" cy="24" r="7"/><path d="M14 96H86"/>',
    rosace: (function () {
      var h = '<circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="34"/><circle cx="50" cy="50" r="9"/>';
      for (var i = 0; i < 12; i++) {
        var a = i * Math.PI / 6, x = 50 + 22 * Math.cos(a), y = 50 + 22 * Math.sin(a);
        h += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="8"/><path d="M' + (50 + 34 * Math.cos(a)).toFixed(1) + ' ' + (50 + 34 * Math.sin(a)).toFixed(1) + 'L' + (50 + 46 * Math.cos(a)).toFixed(1) + ' ' + (50 + 46 * Math.sin(a)).toFixed(1) + '"/>';
      }
      return h;
    })(),
    quadrilobe: '<circle cx="50" cy="32" r="17"/><circle cx="50" cy="68" r="17"/><circle cx="32" cy="50" r="17"/><circle cx="68" cy="50" r="17"/><path d="M50 8L92 50L50 92L8 50Z"/><circle cx="50" cy="50" r="5"/>',
    abeille: '<ellipse cx="50" cy="60" rx="11" ry="20"/><circle cx="50" cy="34" r="7"/><path d="M40 54H60M40 62H60M41 70H59"/><path d="M39 46Q14 26 18 46Q22 60 40 52M61 46Q86 26 82 46Q78 60 60 52"/><path d="M46 28Q40 18 34 16M54 28Q60 18 66 16"/>',
    couronne: '<path d="M18 74H82L86 46L68 58L50 30L32 58L14 46Z"/><path d="M18 82H82"/><circle cx="50" cy="22" r="5"/><path d="M50 10V17M45 13H55"/><circle cx="14" cy="44" r="3"/><circle cx="86" cy="44" r="3"/><circle cx="50" cy="66" r="4"/>',
    monogramme: '<path d="M34 72V30L66 72V30" stroke-width="3"/><path d="M22 86Q8 56 22 22M78 86Q92 56 78 22"/><path d="M18 74l-8-4M14 60l-8-2M14 46l-8 0M18 32l-7 3M82 74l8-4M86 60l8-2M86 46l8 0M82 32l7 3"/><path d="M38 20L44 12L50 18L56 12L62 20Z"/>',
    pinacle: '<path d="M50 4L64 70H36Z"/><path d="M36 70H64V96H36Z"/><path d="M44 96V80Q50 74 56 80V96"/><path d="M57 22q6-2 5-7M60 38q7-2 6-8M63 54q7-2 6-8M43 22q-6-2-5-7M40 38q-7-2-6-8M37 54q-7-2-6-8"/><circle cx="50" cy="4" r="3"/>',
    console: '<path d="M20 10H80V22H20Z"/><path d="M30 22Q30 52 58 58Q78 62 74 80Q70 94 56 88Q46 82 54 74"/><path d="M70 22Q70 40 56 46"/><circle cx="58" cy="78" r="4"/>',
    balustre: '<path d="M30 8H70M34 14H66"/><path d="M42 14Q36 26 44 34Q30 46 32 64Q34 78 44 84H56Q66 78 68 64Q70 46 56 34Q64 26 58 14"/><path d="M34 90H66M30 96H70"/>',
    fleuron: '<path d="M50 96V54"/><path d="M50 54Q30 46 34 24Q44 30 50 42Q56 30 66 24Q70 46 50 54Z"/><path d="M50 42Q46 20 50 6Q54 20 50 42"/><path d="M50 74Q34 74 30 62M50 74Q66 74 70 62"/>',
    arcboutant: '<path d="M72 96V20H88V96"/><path d="M80 20L76 8L84 8Z"/><path d="M8 96V58H22V96"/><path d="M22 66Q46 64 72 30"/><path d="M22 74Q50 70 72 42"/><path d="M15 58L12 48H18Z"/><path d="M76 34H84M76 52H84M76 70H84"/>',
    trefle: '<circle cx="50" cy="30" r="17"/><circle cx="32" cy="60" r="17"/><circle cx="68" cy="60" r="17"/><path d="M50 4Q86 4 92 44Q96 90 50 96Q4 90 8 44Q14 4 50 4Z"/><circle cx="50" cy="50" r="4"/>',
    chapiteau: '<path d="M14 18H86V26H14Z"/><path d="M22 26Q10 30 14 40Q20 46 26 38M78 26Q90 30 86 40Q80 46 74 38"/><path d="M28 26Q36 46 50 40Q64 46 72 26"/><path d="M32 40Q40 54 50 50Q60 54 68 40"/><path d="M34 52H66"/><path d="M38 52V96M46 52V96M54 52V96M62 52V96"/>',
    lanterne: '<path d="M48 4H52V12H48Z"/><path d="M36 22L50 12L64 22Z"/><path d="M36 22H64L60 58H40Z"/><path d="M50 22V58M43 30Q50 38 57 30"/><path d="M38 58H62V64H38Z"/><path d="M47 64H53V96H47Z"/><path d="M40 96H60"/><path d="M53 74Q70 74 72 64"/>',
    pendule: '<path d="M22 92H78V84H22Z"/><path d="M28 84V40Q28 18 50 14Q72 18 72 40V84"/><circle cx="50" cy="44" r="16"/><path d="M50 44V34M50 44L58 48"/><path d="M50 62V76"/><circle cx="50" cy="78" r="4"/><path d="M44 14Q50 2 56 14"/>',
    ferronnerie: '<path d="M50 96V8"/><path d="M50 30Q22 30 22 52Q22 66 34 64Q44 62 40 54Q36 48 30 54"/><path d="M50 30Q78 30 78 52Q78 66 66 64Q56 62 60 54Q64 48 70 54"/><path d="M50 70Q30 70 26 86M50 70Q70 70 74 86"/><path d="M50 8L44 18H56Z"/>',
    vitrail: '<path d="M18 96V40Q18 10 50 4Q82 10 82 40V96Z"/><path d="M18 52L50 20L82 52M18 84L50 52L82 84M18 52L50 84L82 52M18 20L50 52L82 20"/><path d="M50 4V96"/>',
    voute: '<path d="M6 92Q6 24 50 8Q94 24 94 92"/><path d="M6 92L94 8M94 92L6 8"/><circle cx="50" cy="50" r="7"/><path d="M50 8V43M50 57V92"/><path d="M28 92Q28 54 50 50Q72 54 72 92"/>',
    miroir: '<ellipse cx="50" cy="56" rx="24" ry="32"/><ellipse cx="50" cy="56" rx="18" ry="26"/><path d="M30 28Q32 14 50 10Q68 14 70 28"/><path d="M42 12Q50 0 58 12"/><circle cx="50" cy="20" r="4"/><path d="M34 86Q50 98 66 86"/>',
    aigle: '<path d="M50 30Q44 20 50 12Q58 16 56 24"/><path d="M50 30Q40 34 42 56L50 72L58 56Q60 34 50 30Z"/><path d="M42 40Q24 22 10 30Q20 34 16 42Q28 40 30 50Q36 44 42 48"/><path d="M58 40Q76 22 90 30Q80 34 84 42Q72 40 70 50Q64 44 58 48"/><path d="M44 72L40 86M56 72L60 86M30 88H70"/>',
    feston: '<path d="M6 14H94"/><path d="M6 14Q28 50 50 14Q72 50 94 14"/><path d="M14 30Q28 62 50 30Q72 62 86 30"/><circle cx="6" cy="14" r="4"/><circle cx="50" cy="14" r="4"/><circle cx="94" cy="14" r="4"/><path d="M6 18V40M94 18V40M50 18V30"/><circle cx="6" cy="44" r="3"/><circle cx="94" cy="44" r="3"/>'
  };
  function initMotifs() {
    var noms = Object.keys(MOTIFS), cal = d.createElement('div'), graine = 7;
    function rnd() { graine = (graine * 16807) % 2147483647; return graine / 2147483647; } // disposition stable d'une visite à l'autre
    cal.className = 'motifs'; cal.setAttribute('aria-hidden', 'true');
    var h = '';
    for (var i = 0; i < 27; i++) { // 18 motifs + 50 %
      var taille = 70 + Math.round(rnd() * 110);
      h += '<svg viewBox="0 0 100 100" style="left:' + (rnd() * 96).toFixed(1) + '%;top:' + (rnd() * 94).toFixed(1) + '%;width:' + taille + 'px;height:' + taille +
        'px;animation-duration:' + (22 + Math.round(rnd() * 20)) + 's;animation-delay:-' + Math.round(rnd() * 40) + 's"><g>' + MOTIFS[noms[i % noms.length]] + '</g></svg>';
    }
    cal.innerHTML = h;
    d.body.insertBefore(cal, d.body.firstChild);
  }

  /* ---------- Sauvegarde / restauration ---------- */
  C.exportJSON = function () {
    var n = new Date(), stamp = C.ymd(n) + '-' + ('0' + n.getHours()).slice(-2) + 'h' + ('0' + n.getMinutes()).slice(-2);
    C.db.lastBackup = n.toISOString();
    C.save();
    C.download('cabinet-sauvegarde-' + stamp + '.json', JSON.stringify(C.db, null, 1), 'application/json');
    C.render();
  };
  C.importJSON = function (file) {
    var r = new FileReader();
    r.onload = function () {
      var o = C.load(r.result);
      if (!o) { alert('Ce fichier n\'est pas une sauvegarde valide du Cabinet impérial.'); return; }
      var resume = 'Contenu de la sauvegarde :\n' +
        '• ' + o.events.length + ' événements, ' + o.tasks.length + ' tâches\n' +
        '• ' + o.mvts.length + ' mouvements, ' + o.factures.length + ' factures\n' +
        '• ' + o.annonces.length + ' annonces\n' +
        'Dernière sauvegarde notée : ' + (o.lastBackup ? new Date(o.lastBackup).toLocaleString('fr-BE') : 'inconnue') + '\n\n' +
        'Remplacer TOUTES les données actuelles par cette sauvegarde ?';
      if (!confirm(resume)) return;
      C.db = o; C.save(); C.applyCalme(); C.render();
      C.toast('Sauvegarde restaurée.');
    };
    r.readAsText(file);
  };

  C.start = function () {
    // Windows de Pascal a les « effets d'animation » coupés : « comme Windows » figerait tout. Animé par défaut tant qu'il n'a pas choisi.
    if (!C.db.params.reduceChoisi) C.db.params.reduce = 'non';
    C.applyCalme();
    refreshToolbar();
    initMotifs();
    C.go(location.hash.slice(1) || 'accueil');
    if (C.startHooks) C.startHooks.forEach(function (f) { f(); });
  };
})();
