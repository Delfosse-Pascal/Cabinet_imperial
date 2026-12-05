/* =========================================================
   Bonnes affaires — carnet de veille (saisie manuelle, décision D5)
   et comparateur de favoris.
   Rien n'est inventé : prix, distance, état absents = « non renseigné ».
   Distance : saisie par Pascal, sinon calculée à vol d'oiseau (table GeoNames).
   Automobile : coût total estimé à part du prix du vendeur, points de vigilance (Car-Pass, contrôle technique…).
   ========================================================= */
(function () {
  var db = function () { return C.db; };
  var ONI = ['inconnu', 'oui', 'non'];
  // champs propres : 'clé|Libellé' ou 'clé|Libellé|type' (number, date, sel:a,b,c) ; suffixe '?' = oui / non / inconnu
  var CATS = {
    automobile: { l: 'Automobile',
      f: 'marque|Marque;modele|Modèle;version|Version / finition;annee|Année|number;km|Kilométrage annoncé (km)|number;' +
        'carburant|Carburant|sel:inconnu,essence,diesel,hybride,hybride rechargeable,électrique,GPL / CNG;boite|Boîte|sel:inconnue,manuelle,automatique;' +
        'puissance|Puissance (kW)|number;euro|Norme Euro|sel:inconnue,Euro 1,Euro 2,Euro 3,Euro 4,Euro 5,Euro 6,Euro 6d,électrique;' +
        'ct_date|Date du dernier contrôle technique|date;ct_res|Résultat du contrôle technique|sel:inconnu,favorable (vert),favorable avec remarques,à représenter (rouge),refusé;' +
        'carpass|Car-Pass fourni?;carpass_km|Dernier kilométrage du Car-Pass (km)|number;proprio|Nombre de propriétaires|number;entretien|Carnet d\'entretien?;garantie|Garantie (durée, par qui)',
      check: ['Car-Pass remis et cohérent avec le compteur', 'Contrôle technique récent, certificat en main', 'Carnet d\'entretien et factures', 'Essai routier, démarrage à froid',
        'Numéro de châssis identique sur la carte grise et la voiture', 'Jamais d\'acompte avant d\'avoir vu la voiture'] },
    friperie: { l: 'Friperie', f: 'taille|Taille;matiere|Matière;marque|Marque', check: ['Taches, trous, odeurs', 'Fermetures et coutures', 'Taille réelle (mesures)'] },
    antiquites: { l: 'Antiquités', f: 'epoque|Époque;style|Style;provenance|Provenance;certificat|Certificat / expertise?', check: ['Signatures, marques, poinçons', 'Restaurations visibles', 'Provenance documentée'] },
    brocante: { l: 'Brocante', f: 'objet|Type d\'objet;epoque|Époque', check: ['État réel en main', 'Pièces manquantes', 'Prix négociable ?'] },
    mobilier: { l: 'Mobilier ancien', f: 'style|Style;epoque|Époque;dimensions|Dimensions (L×P×H);essence|Essence de bois', check: ['Vers / galeries de xylophages', 'Stabilité, assemblages', 'Passage des portes, transport'] },
    decoration: { l: 'Décoration', f: 'style|Style;matiere|Matière;dimensions|Dimensions', check: ['Éclats, fêles', 'Dimensions adaptées'] },
    bijoux: { l: 'Bijoux', f: 'metal|Métal;poincon|Poinçon;poids|Poids (g);pierres|Pierres', check: ['Poinçon lisible', 'Poids vérifié', 'Fermoir solide', 'Certificat pour les pierres'] },
    collections: { l: 'Collections', f: 'theme|Thème;reference|Référence / cote;rarete|Rareté annoncée', check: ['Authenticité', 'État de conservation', 'Cote d\'un catalogue reconnu'] },
    livres: { l: 'Livres & documents', f: 'auteur|Auteur;edition|Édition;annee|Année;reliure|État de la reliure', check: ['Pages manquantes', 'Rousseurs, humidité', 'Édition originale ?'] },
    luminaires: { l: 'Luminaires', f: 'type|Type;epoque|Époque;recable|Recâblé?;terre|Prise de terre?', check: ['Câblage refait par un électricien', 'Douilles et interrupteur', 'Mise à la terre'] },
    outillage: { l: 'Outillage', f: 'marque|Marque;type|Type;alimentation|Alimentation (secteur, batterie…)', check: ['Fonctionne sous vos yeux', 'Batterie / chargeur fournis', 'Sécurités en place'] },
    informatique: { l: 'Informatique', f: 'modele|Modèle;annee|Année;batterie|État de la batterie;garantie|Garantie restante', check: ['Démarrage et tests', 'Compte / verrouillage retiré', 'Facture d\'origine'] },
    vintage: { l: 'Vêtements vintage', f: 'taille|Taille;epoque|Époque;matiere|Matière', check: ['Taille d\'époque ≠ taille actuelle', 'Tissu fragilisé'] },
    jardin: { l: 'Jardin', f: 'type|Type;dimensions|Dimensions;materiau|Matériau', check: ['Rouille, pourriture', 'Transport'] }
  };
  C.CATS_AFF = CATS;
  var STATUTS = ['À voir', 'Contacté', 'Visite prévue', 'Négociation', 'Acheté', 'Écarté', 'Disparu'];
  var ETATS = ['non renseigné', 'neuf', 'très bon', 'bon', 'correct', 'à restaurer', 'pour pièces'];
  var AVERT_LUM = 'Appareil ancien : faire vérifier le câblage, l\'isolation et la terre par un électricien avant usage. Ne pas brancher un câble textile d\'origine en l\'état.';
  function champs(cat) {
    return CATS[cat].f.split(';').map(function (s) {
      var p = s.split('|'), oni = /\?$/.test(p[1]), t = p[2] || 'text', sel = t.indexOf('sel:') === 0;
      return { k: 'x_' + p[0], l: p[1].replace(/\?$/, ''), t: oni || sel ? 'select' : t, o: oni ? ONI : sel ? t.slice(4).split(',') : null, oni: oni };
    });
  }

  /* ---------- Automobile : coût total estimé et points de vigilance ----------
     Tous les montants viennent de Pascal (devis, simulateur de sa Région…). Une ligne vide reste vide : le total est alors « partiel ». */
  var COUT = [['tmc', 'Taxe de mise en circulation', 'u'], ['immat', 'Immatriculation, plaque, contrôle technique', 'u'], ['repar', 'Réparations / remise en état prévues', 'u'],
    ['assur', 'Assurance', 'a'], ['taxe', 'Taxe de circulation', 'a'], ['entretien', 'Entretien courant', 'a']];
  C.coutAuto = function (a) {
    var c = a.cout || {}, prix = C.prixActuel(a), ans = c.ans || 3, lignes = [], u = 0, an = 0, manquants = [];
    if (prix == null) manquants.push('prix du vendeur');
    COUT.forEach(function (d) {
      var v = c[d[0]] == null ? null : c[d[0]];
      lignes.push({ l: d[1] + (d[2] === 'a' ? ' (par an)' : ''), v: v, src: v == null ? 'non renseigné' : 'saisi par vous' });
      if (v == null) manquants.push(d[1].toLowerCase()); else if (d[2] === 'u') u += v; else an += v;
    });
    var carb = c.kmAn != null && c.conso != null && c.prixCarb != null ? Math.round(c.kmAn / 100 * c.conso * c.prixCarb) : null;
    lignes.push({ l: 'Carburant / énergie (par an)', v: carb, src: carb == null ? 'non renseigné' : 'calculé : ' + c.kmAn.toLocaleString('fr-BE') + ' km × ' + String(c.conso).replace('.', ',') + ' /100 km × ' + C.fmt(c.prixCarb) });
    if (carb == null) manquants.push('carburant'); else an += carb;
    return { prix: prix, lignes: lignes, unique: u, annuel: an, ans: ans, an1: (prix || 0) + u + an, nAns: (prix || 0) + u + an * ans, manquants: manquants };
  };
  C.vigilanceAuto = function (a) { // avertissements à vérifier, jamais un verdict
    var x = a.x || {}, out = [], auj = C.today();
    if (x.carpass === 'non') out.push('Car-Pass non fourni : en Belgique, le vendeur doit le remettre lors de la vente d\'une voiture d\'occasion.');
    else if (x.carpass !== 'oui') out.push('Car-Pass : à demander au vendeur.');
    if (x.km != null && x.carpass_km != null && x.km < x.carpass_km) out.push('Kilométrage annoncé (' + x.km.toLocaleString('fr-BE') + ' km) inférieur au dernier relevé du Car-Pass (' + x.carpass_km.toLocaleString('fr-BE') + ' km) : incohérence à éclaircir.');
    if (!x.ct_date) out.push('Date du dernier contrôle technique inconnue.');
    else if (C.diffDays(x.ct_date, auj) > 61) out.push('Contrôle technique du ' + C.dateCourt(x.ct_date) + ' (plus de 2 mois) : pour une vente d\'occasion, un contrôle récent est en principe demandé — à vérifier.');
    if (/représenter|refusé/.test(x.ct_res || '')) out.push('Dernier contrôle technique : ' + x.ct_res + '.');
    if (x.entretien === 'non') out.push('Pas de carnet d\'entretien.');
    if (!x.euro || x.euro === 'inconnue') out.push('Norme Euro inconnue : vérifier l\'accès aux zones de basses émissions (Bruxelles, Anvers, Gand…).');
    var p = C.prixActuel(a), ref = db().annonces.filter(function (o) { return o !== a && o.cat === 'automobile' && C.prixActuel(o) != null; }).map(C.prixActuel);
    if (p != null && ref.length >= 3 && p < C.median(ref) * 0.7) out.push('Prix très inférieur à vos autres relevés : prudence (arnaques fréquentes : acompte demandé à distance, vendeur « à l\'étranger »).');
    return out;
  };
  function coutHTML(a) { // 2 colonnes (libellé | montant + source) : lisible sur un petit iPhone
    var k = C.coutAuto(a), part = k.manquants.length ? '<br><span class="badge">partiel : ' + k.manquants.length + ' ligne(s) non renseignée(s)</span>' : '';
    var ligne = function (l, v, sous) { return '<tr><th scope="row">' + l + '</th><td class="num cout">' + v + (sous ? '<br><small>' + sous + '</small>' : '') + '</td></tr>'; };
    return '<div class="tbl"><table class="cout">' + ligne('Prix du vendeur (tel qu\'annoncé)', C.esc(C.fmt(k.prix))) +
      k.lignes.map(function (l) { return ligne(C.esc(l.l), C.esc(C.fmt(l.v)), l.v == null ? '' : C.esc(l.src)); }).join('') +
      ligne('Coût de la 1re année', '<strong>' + C.esc(C.fmt(k.an1)) + '</strong>' + part) +
      ligne('Coût sur ' + k.ans + ' ans', '<strong>' + C.esc(C.fmt(k.nAns)) + '</strong>' + part) + '</table></div>';
  }
  function editCout(a) {
    var v = C.vigilanceAuto(a);
    C.form({
      titre: 'Coût total estimé — ' + a.titre,
      intro: coutHTML(a) + (v.length ? '<p><strong>Points de vigilance</strong></p><ul>' + v.map(function (t) { return '<li>' + C.esc(t) + '</li>'; }).join('') + '</ul>' : '') +
        '<p><small>Le prix du vendeur n\'est jamais modifié. Recopiez vos propres montants (simulateur de taxe de votre Région, devis d\'assurance…) : le Cabinet n\'invente aucun chiffre.</small></p>',
      val: a.cout || { ans: 3 },
      champs: [
        { k: 'tmc', l: 'Taxe de mise en circulation (€, une fois)', t: 'money' },
        { k: 'immat', l: 'Immatriculation, plaque, contrôle technique (€, une fois)', t: 'money' },
        { k: 'repar', l: 'Réparations / remise en état prévues (€, une fois)', t: 'money' },
        { k: 'assur', l: 'Assurance (€ par an)', t: 'money' },
        { k: 'taxe', l: 'Taxe de circulation (€ par an)', t: 'money' },
        { k: 'entretien', l: 'Entretien courant (€ par an)', t: 'money' },
        { k: 'kmAn', l: 'Kilomètres par an', t: 'number' },
        { k: 'conso', l: 'Consommation (litres ou kWh pour 100 km)', t: 'number' },
        { k: 'prixCarb', l: 'Prix du carburant ou de l\'électricité (€ par litre ou par kWh)', t: 'money' },
        { k: 'ans', l: 'Durée de calcul (années)', t: 'number' }
      ],
      ok: function (val) {
        if (val.ans != null && !(val.ans >= 1 && val.ans <= 30)) { alert('Durée : entre 1 et 30 ans.'); return; }
        a.cout = val;
        C.commit();
        var k = C.coutAuto(a);
        C.toast('Coût de la 1re année : ' + C.fmt(k.an1) + (k.manquants.length ? ' (partiel)' : ''));
      }
    });
  }
  C.source = function (url) {
    var h;
    try { h = new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return ''; }
    var m = [[/2ememain|marktplaats/, '2ememain'], [/autoscout24/, 'AutoScout24'], [/gocar/, 'Gocar'], [/facebook/, 'Facebook Marketplace'],
      [/vinted/, 'Vinted'], [/ebay/, 'eBay'], [/leboncoin/, 'Leboncoin'], [/immoweb/, 'Immoweb']];
    for (var i = 0; i < m.length; i++) if (m[i][0].test(h)) return m[i][1];
    return h;
  };
  C.prixActuel = function (a) { var h = a.hist || []; return h.length ? h[h.length - 1].p : null; };
  C.varPrix = function (a) { // % entre les deux derniers relevés de prix connus
    var h = (a.hist || []).filter(function (x) { return x.p != null; });
    if (h.length < 2) return null;
    var p0 = h[h.length - 2].p, p1 = h[h.length - 1].p;
    return p0 && p1 !== p0 ? Math.round((p1 - p0) * 100 / p0) : null;
  };

  C.distance = function (a) { // saisie de Pascal prioritaire ; sinon vol d’oiseau depuis le lieu de référence ; sinon null
    if (a.dist != null) return { km: a.dist, txt: a.dist + ' km (saisie)' };
    var ref = C.geoTexte(db().params.ville), pt = C.geo(a.cp, a.ville);
    if (!ref || !pt) return null;
    var km = Math.round(C.km(ref, pt));
    return { km: km, txt: '≈ ' + km + ' km à vol d’oiseau' };
  };
  var distKm = function (a) { var d = C.distance(a); return d ? d.km : null; };

  var st = { tri: 'vu', sens: -1, q: '', cat: '', statut: '', min: '', max: '', rayon: '', prevVisit: null, vu: false };

  /* ---------- Fiche ---------- */
  function editer(a, cat) {
    var neuf = !a;
    if (neuf && !cat) { // choix de la catégorie d'abord : les champs propres en dépendent
      C.form({
        titre: 'Nouvelle annonce — catégorie',
        champs: [{ k: 'cat', l: 'Catégorie', t: 'select', o: Object.keys(CATS).map(function (k) { return [k, CATS[k].l]; }) }],
        ok: function (v) { setTimeout(function () { editer(null, v.cat); }, 0); }
      });
      return;
    }
    a = a || { cat: cat, statut: 'À voir', etat: 'non renseigné', hist: [] };
    var val = Object.assign({}, a, a.x ? Object.keys(a.x).reduce(function (o, k) { o['x_' + k] = a.x[k]; return o; }, {}) : {});
    val.prix = C.prixActuel(a);
    C.form({
      titre: (neuf ? 'Nouvelle annonce' : 'Modifier l\'annonce') + ' — ' + CATS[a.cat].l,
      intro: a.cat === 'luminaires' ? '⚠ ' + C.esc(AVERT_LUM) : null,
      val: val,
      champs: [
        { k: 'url', l: 'Lien de l\'annonce', t: 'url', aide: 'La source est déduite du lien. Rien n\'est téléchargé.' },
        { k: 'titre', l: 'Titre', req: true },
        { k: 'prix', l: 'Prix demandé (€)', t: 'money', aide: 'Laisser vide si le prix n\'est pas affiché.' },
        { k: 'ville', l: 'Ville' },
        { k: 'cp', l: 'Code postal' },
        { k: 'dist', l: 'Distance par la route (km), si vous la connaissez', t: 'number', aide: 'Laisser vide : le Cabinet calcule la distance à vol d’oiseau depuis votre lieu de référence (code postal ou ville belge).' },
        { k: 'etat', l: 'État', t: 'select', o: ETATS },
        { k: 'vendeur', l: 'Vendeur', t: 'select', o: ['inconnu', 'particulier', 'professionnel'] },
        { k: 'statut', l: 'Statut', t: 'select', o: STATUTS },
        { k: 'note', l: 'Note personnelle', t: 'textarea' }
      ].concat(champs(a.cat)),
      ok: function (v) {
        var x = {};
        Object.keys(v).forEach(function (k) { if (k.indexOf('x_') === 0) { x[k.slice(2)] = v[k]; delete v[k]; } });
        var prix = v.prix; delete v.prix;
        v.x = x; v.source = C.source(v.url);
        if (neuf) { v.id = C.uid(); v.cat = a.cat; v.ajout = new Date().toISOString(); v.hist = []; db().annonces.push(v); a = v; }
        else Object.assign(a, v);
        if (neuf || prix !== C.prixActuel(a)) a.hist.push({ d: C.today(), p: prix });
        a.vu = C.today();
        C.commit();
      },
      suppr: neuf ? null : function () {
        db().annonces = db().annonces.filter(function (x) { return x !== a; });
        db().compare = db().compare.filter(function (id) { return id !== a.id; });
        C.commit();
      }
    });
  }
  function reverifier(a) {
    C.form({
      titre: 'Revérifié aujourd\'hui — ' + a.titre,
      intro: 'Ouvrez l\'annonce, puis notez ce que vous voyez. Prix actuel enregistré : <strong>' + C.esc(C.fmt(C.prixActuel(a))) + '</strong>.',
      val: { quoi: 'inchange' },
      champs: [
        { k: 'quoi', l: 'Constat', t: 'select', o: [['inchange', 'Inchangée'], ['prix', 'Le prix a changé'], ['disparue', 'Annonce disparue / vendue']] },
        { k: 'prix', l: 'Nouveau prix (€) si changé', t: 'money' }
      ],
      ok: function (v) {
        if (v.quoi === 'prix') {
          if (v.prix == null) { alert('Indiquez le nouveau prix.'); return; }
          a.hist.push({ d: C.today(), p: v.prix });
        } else if (v.quoi === 'disparue') a.statut = 'Disparu';
        a.vu = C.today();
        C.commit();
      }
    });
  }

  /* ---------- Tableau ---------- */
  var COLS = [['sel', 'Comparer'], ['titre', 'Titre'], ['cat', 'Catégorie'], ['prix', 'Prix'], ['ville', 'Lieu'], ['dist', 'Distance'], ['source', 'Source'], ['vu', 'Vu le'], ['etat', 'État'], ['statut', 'Statut'], ['act', 'Actions']];
  function cle(a, k) {
    if (k === 'prix') return C.prixActuel(a);
    if (k === 'cat') return CATS[a.cat].l;
    if (k === 'dist') return distKm(a);
    return a[k];
  }
  function filtrer() {
    var q = st.q.toLowerCase(), min = C.parseMoney(st.min), max = C.parseMoney(st.max), r = st.rayon === '' ? null : +st.rayon, horsRayon = 0;
    var l = db().annonces.filter(function (a) {
      var p = C.prixActuel(a);
      if (q && (a.titre + ' ' + (a.note || '') + ' ' + (a.ville || '')).toLowerCase().indexOf(q) < 0) return false;
      if (st.cat && a.cat !== st.cat) return false;
      if (st.statut && a.statut !== st.statut) return false;
      if (min && (p == null || p < min)) return false;
      if (max && (p == null || p > max)) return false;
      if (r != null && (distKm(a) == null || distKm(a) > r)) { horsRayon++; return false; }
      return true;
    });
    l.sort(function (x, y) {
      var a = cle(x, st.tri), b = cle(y, st.tri);
      if (a == null || a === '') return 1; if (b == null || b === '') return -1; // « non renseigné » toujours en bas
      return (typeof a === 'number' ? a - b : String(a).localeCompare(String(b), 'fr')) * st.sens;
    });
    return { l: l, horsRayon: horsRayon };
  }
  function badges(a) {
    var b = '', v = C.varPrix(a);
    if (st.prevVisit && a.ajout > st.prevVisit) b += '<span class="badge">Nouveau</span>';
    if (v != null) b += '<span class="badge">Prix ' + (v < 0 ? '↓ ' : '↑ +') + v + ' %</span>';
    if (a.cat === 'luminaires') b += '<span class="badge" title="' + C.esc(AVERT_LUM) + '">⚠ électricité</span>';
    if (a.cat === 'automobile') { var n = C.vigilanceAuto(a).length; if (n) b += '<span class="badge">⚠ ' + n + ' point(s) à vérifier</span>'; }
    return b;
  }
  function tableau() {
    var r = filtrer(), cmp = db().compare;
    var h = '<p>' + r.l.length + ' annonce(s)' + (r.horsRayon ? ' — ' + r.horsRayon + ' masquée(s) par le rayon (distance inconnue ou trop grande)' : '') + '</p>';
    if (!r.l.length) return h;
    h += '<div class="tbl"><table><tr>' + COLS.map(function (c) {
      if (c[0] === 'sel' || c[0] === 'act') return '<th scope="col">' + c[1] + '</th>';
      var sort = st.tri === c[0] ? (st.sens > 0 ? 'ascending' : 'descending') : 'none';
      return '<th scope="col" aria-sort="' + sort + '"' + (c[0] === 'prix' || c[0] === 'dist' ? ' class="num"' : '') + '><button type="button" data-tri="' + c[0] + '">' + c[1] +
        (sort === 'none' ? '' : sort === 'ascending' ? ' ▲' : ' ▼') + '</button></th>';
    }).join('') + '</tr>';
    r.l.forEach(function (a) {
      var on = cmp.indexOf(a.id) >= 0;
      h += '<tr><td><input type="checkbox" data-cmp="' + a.id + '"' + (on ? ' checked' : '') + ' aria-label="Comparer ' + C.esc(a.titre) + '"></td>' +
        '<td>' + (a.url ? '<a href="' + C.esc(a.url) + '" target="_blank" rel="noopener noreferrer">' + C.esc(a.titre) + '</a>' : C.esc(a.titre)) + ' ' + badges(a) + '</td>' +
        '<td>' + C.esc(CATS[a.cat].l) + '</td><td class="num">' + C.esc(C.fmt(C.prixActuel(a))) +
          (a.cat === 'automobile' && a.cout ? '<br><small>coût 1re année : ' + C.esc(C.fmt(C.coutAuto(a).an1)) + (C.coutAuto(a).manquants.length ? ' (partiel)' : '') + '</small>' : '') + '</td>' +
        '<td>' + C.esc([a.cp, a.ville].filter(Boolean).join(' ') || 'non renseigné') + '</td>' +
        '<td class="num">' + C.esc((C.distance(a) || { txt: 'non renseignée' }).txt) + '</td>' +
        '<td>' + C.esc(a.source || '—') + '</td><td>' + C.dateCourt(a.vu) + '</td><td>' + C.esc(a.etat) + '</td><td>' + C.esc(a.statut) + '</td>' +
        '<td><button type="button" class="b mini" data-rev="' + a.id + '">Revérifié</button> <button type="button" class="b b2 mini" data-ed="' + a.id + '">Fiche</button>' +
        (a.cat === 'automobile' ? ' <button type="button" class="b b2 mini" data-cout="' + a.id + '">Coût</button>' : '') + '</td></tr>';
    });
    return h + '</table></div>';
  }

  C.mods.affaires = {
    render: function (el) {
      if (!st.vu) { st.prevVisit = db().lastVisitAff; st.vu = true; }
      var opt = function (l, v) { return l.map(function (o) { return '<option value="' + C.esc(o[0]) + '"' + (o[0] === v ? ' selected' : '') + '>' + C.esc(o[1]) + '</option>'; }).join(''); };
      el.innerHTML = '<h2>Bonnes affaires — carnet de veille</h2>' +
        '<p class="muted">Saisie manuelle : collez le lien, recopiez prix et lieu. Aucun site n\'est interrogé automatiquement (conditions d\'utilisation de 2ememain, AutoScout24, Facebook…). Astuce : activez les alertes e-mail des recherches enregistrées sur ces sites.</p>' +
        '<div class="row"><button type="button" class="b" data-x="new">+ Annonce</button><span class="spacer"></span>' +
        '<a class="b b2" href="#comparateur">Comparer la sélection (' + db().compare.length + ')</a></div>' +
        '<fieldset><legend>Filtres</legend><div class="row">' +
        '<label>Texte <input id="af-q" type="search" value="' + C.esc(st.q) + '"></label>' +
        '<label>Catégorie <select id="af-cat"><option value="">toutes</option>' + opt(Object.keys(CATS).map(function (k) { return [k, CATS[k].l]; }), st.cat) + '</select></label>' +
        '<label>Statut <select id="af-statut"><option value="">tous</option>' + opt(STATUTS.map(function (s) { return [s, s]; }), st.statut) + '</select></label>' +
        '<label>Budget min <input id="af-min" inputmode="decimal" size="7" value="' + C.esc(st.min) + '"></label>' +
        '<label>max <input id="af-max" inputmode="decimal" size="7" value="' + C.esc(st.max) + '"></label>' +
        '<label>Rayon <select id="af-rayon"><option value="">tous</option>' + opt([5, 10, 25, 50, 100].map(function (k) { return [String(k), k + ' km']; }), st.rayon) + '</select></label>' +
        '</div></fieldset><div id="af-res">' + tableau() + '</div>';
    },
    leave: function () { db().lastVisitAff = new Date().toISOString(); st.vu = false; C.save(); }
  };
  addEventListener('pagehide', function () { if (C.tab === 'affaires') C.mods.affaires.leave(); });

  var panel = document.getElementById('affaires');
  var find = function (id) { return db().annonces.find(function (x) { return x.id === id; }); };
  panel.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    var a;
    if ((a = b.getAttribute('data-tri'))) { st.sens = st.tri === a ? -st.sens : 1; st.tri = a; C.render(); }
    else if ((a = b.getAttribute('data-ed'))) editer(find(a));
    else if ((a = b.getAttribute('data-rev'))) reverifier(find(a));
    else if ((a = b.getAttribute('data-cout'))) editCout(find(a));
    else if (b.getAttribute('data-x') === 'new') editer(null);
  });
  panel.addEventListener('change', function (e) {
    var t = e.target, id = t.getAttribute('data-cmp');
    if (id) {
      var l = db().compare;
      if (t.checked) { if (l.length >= 4) { t.checked = false; alert('Le comparateur prend 4 annonces au maximum.'); return; } l.push(id); }
      else db().compare = l.filter(function (x) { return x !== id; });
      C.commit();
      return;
    }
    var k = { 'af-cat': 'cat', 'af-statut': 'statut', 'af-min': 'min', 'af-max': 'max', 'af-rayon': 'rayon' }[t.id];
    if (k) { st[k] = t.value; C.$('#af-res').innerHTML = tableau(); } // filtres : seul le tableau change, le focus reste
  });
  panel.addEventListener('input', function (e) { if (e.target.id === 'af-q') { st.q = e.target.value; C.$('#af-res').innerHTML = tableau(); } });

  /* ---------- Comparateur ---------- */
  C.indice = function (a) { // indice explicatif : jamais de verdict « bonne affaire »
    var p = C.prixActuel(a), pts = [];
    var ref = db().annonces.filter(function (x) { return x !== a && x.cat === a.cat && C.prixActuel(x) != null; }).map(C.prixActuel);
    var med = C.median(ref);
    var txt = p == null ? 'Prix non renseigné.' : ref.length < 3 ? 'Trop peu de relevés dans cette catégorie (' + ref.length + ') pour situer le prix.' :
      'Prix ' + (p <= med ? 'inférieur' : 'supérieur') + ' de ' + Math.abs(Math.round((p - med) * 100 / med)) + ' % à la médiane de vos ' + ref.length + ' autres relevés (' + C.fmt(med) + ').';
    if (a.etat === 'non renseigné') pts.push('état inconnu');
    var dd = C.distance(a); if (!dd) pts.push('distance inconnue'); else if (dd.km > 30) pts.push(dd.txt);
    if (a.vendeur === 'inconnu' || !a.vendeur) pts.push('type de vendeur inconnu');
    if (a.cat === 'automobile') pts = pts.concat(C.vigilanceAuto(a).map(function (t) { return t.replace(/[.]$/, ''); }));
    else champs(a.cat).forEach(function (c) { if (!c.oni) return; var v = (a.x || {})[c.k.slice(2)]; if (!v || v === 'inconnu') pts.push(c.l.toLowerCase() + ' : non renseigné'); else if (v === 'non') pts.push(c.l.toLowerCase() + ' : non'); });
    if (a.vu && C.diffDays(a.vu, C.today()) > 7) pts.push('vérifiée il y a ' + C.diffDays(a.vu, C.today()) + ' jours');
    return txt + (pts.length ? ' Points à vérifier : ' + pts.join(', ') + '.' : '');
  };
  C.mods.comparateur = {
    render: function (el) {
      var l = db().compare.map(find).filter(Boolean);
      var h = '<h2>Comparateur de favoris</h2><p class="muted">Cochez 2 à 4 annonces dans « Bonnes affaires ». Le comparateur met les différences en évidence ; il ne déclare jamais une annonce « bonne affaire » sur le seul prix : vous jugez.</p>';
      if (l.length < 2) { el.innerHTML = h + '<p>Sélection actuelle : ' + l.length + ' annonce(s). <a href="#affaires">Choisir des annonces</a></p>'; return; }
      var lignes = [['Catégorie', function (a) { return CATS[a.cat].l; }], ['Prix demandé', function (a) { return C.fmt(C.prixActuel(a)); }],
        ['Variation du prix', function (a) { var v = C.varPrix(a); return v == null ? '—' : (v > 0 ? '+' : '') + v + ' %'; }],
        ['Relevés de prix', function (a) { return (a.hist || []).map(function (x) { return C.dateCourt(x.d) + ' : ' + C.fmt(x.p); }).join(' · ') || '—'; }],
        ['Lieu', function (a) { return [a.cp, a.ville].filter(Boolean).join(' ') || 'non renseigné'; }],
        ['Distance', function (a) { return (C.distance(a) || { txt: 'non renseignée' }).txt; }],
        ['État', function (a) { return a.etat; }], ['Vendeur', function (a) { return a.vendeur || 'inconnu'; }],
        ['Statut', function (a) { return a.statut; }], ['Source', function (a) { return a.source || '—'; }], ['Vu le', function (a) { return C.dateCourt(a.vu); }]];
      var vus = {};
      l.forEach(function (a) { champs(a.cat).forEach(function (c) { if (!vus[c.k]) { vus[c.k] = 1; lignes.push([c.l, function (x) { var v = (x.x || {})[c.k.slice(2)]; return v == null || v === '' ? 'non renseigné' : c.t === 'date' ? C.dateCourt(v) : String(v); }]); } }); });
      if (l.some(function (a) { return a.cat === 'automobile'; })) {
        var ca = function (f) { return function (a) { if (a.cat !== 'automobile') return '—'; var k = C.coutAuto(a); return C.fmt(f(k)) + (k.manquants.length ? ' (partiel)' : ''); }; };
        lignes.push(['Coût de la 1re année', ca(function (k) { return k.an1; })]);
        lignes.push(['Coût sur la durée choisie', function (a) { return a.cat !== 'automobile' ? '—' : ca(function (k) { return k.nAns; })(a) + ' sur ' + C.coutAuto(a).ans + ' ans'; }]);
        lignes.push(['Points de vigilance', function (a) { return a.cat !== 'automobile' ? '—' : C.vigilanceAuto(a).join(' ') || 'aucun relevé'; }]);
      }
      h += '<div class="tbl"><table><tr><th scope="col">Critère</th>' + l.map(function (a) {
        return '<th scope="col">' + C.esc(a.titre) + ' <button type="button" class="b b2 mini" data-ret="' + a.id + '">Retirer</button></th>';
      }).join('') + '</tr>';
      lignes.forEach(function (r) {
        var v = l.map(r[1]), diff = v.some(function (x) { return x !== v[0]; });
        h += '<tr' + (diff ? ' class="diff"' : '') + '><th scope="row">' + C.esc(r[0]) + (diff ? ' <small>≠</small>' : '') + '</th>' + v.map(function (x) { return '<td>' + C.esc(x) + '</td>'; }).join('') + '</tr>';
      });
      h += '<tr><th scope="row">Indice explicatif</th>' + l.map(function (a) { return '<td>' + C.esc(C.indice(a)) + '</td>'; }).join('') + '</tr></table></div>' +
        '<p class="muted"><small>≠ et fond teinté : valeurs différentes entre les annonces.</small></p>';
      l.forEach(function (a) {
        h += '<details><summary>Liste de contrôle avant achat — ' + C.esc(a.titre) + '</summary><ul>' + CATS[a.cat].check.map(function (c) { return '<li>' + C.esc(c) + '</li>'; }).join('') + '</ul>' +
          (a.cat === 'luminaires' ? '<p class="avert">⚠ ' + C.esc(AVERT_LUM) + '</p>' : '') + '</details>';
      });
      el.innerHTML = h;
    }
  };
  document.getElementById('comparateur').addEventListener('click', function (e) {
    var b = e.target.closest('[data-ret]');
    if (!b) return;
    var id = b.getAttribute('data-ret');
    db().compare = db().compare.filter(function (x) { return x !== id; });
    C.commit();
  });
})();
