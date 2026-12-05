/* =========================================================
   Finances — mouvements, budget prévu / réel, factures, bilan annuel, CSV
   Montants en centimes entiers. Le solde est déclaré par Pascal, jamais deviné.
   ========================================================= */
(function () {
  var db = function () { return C.db; };
  var SOUS = [['mvts', 'Mouvements'], ['budget', 'Budget prévu / réel'], ['factures', 'Factures'], ['annuel', 'Bilan annuel'],
    ['epargne', 'Épargne'], ['simu', 'Simulations'], ['credit', 'Crédit']];
  var REC = [['non', 'aucune'], ['mois', 'mensuelle'], ['trimestre', 'trimestrielle'], ['an', 'annuelle']];
  var st = { sous: 'mvts', mois: C.today().slice(0, 7), an: new Date().getFullYear(),
    sim: { capital: '', versement: '100', taux: '2', ans: '10' }, cr: { montant: '10000', taux: '6', mois: '60', methode: 'equiv' } };

  C.addMoisJour = function (s, n) { // même jour du mois, ramené au dernier jour si le mois est plus court
    var x = C.d(s), j = x.getDate(), t = new Date(x.getFullYear(), x.getMonth() + n, 1);
    t.setDate(Math.min(j, new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()));
    return C.ymd(t);
  };
  C.totaux = function (prefixe) { // prefixe 'AAAA-MM' ou 'AAAA'
    var r = { rev: 0, dep: 0, cats: {} };
    db().mvts.forEach(function (m) {
      if (m.date.indexOf(prefixe) !== 0) return;
      r[m.type] += m.montant;
      if (m.type === 'dep') r.cats[m.cat] = (r.cats[m.cat] || 0) + m.montant;
    });
    return r;
  };
  C.csv = function (lignes) {
    return '﻿' + lignes.map(function (l) {
      return l.map(function (c) {
        c = c == null ? '' : String(c);
        return /[;"\n\r]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c;
      }).join(';');
    }).join('\r\n');
  };
  C.barres = function (items, titre) { // barres horizontales SVG ; p = valeur prévue (facultative)
    if (!items.length) return '';
    var max = Math.max.apply(null, items.map(function (i) { return Math.max(i.v, i.p || 0); })) || 1;
    var h = items.length * 26 + 6, s = '<svg class="barres" viewBox="0 0 640 ' + h + '" width="100%" role="img" aria-label="' + C.esc(titre) + ' (valeurs détaillées dans le tableau)">';
    items.forEach(function (it, k) {
      var y = k * 26 + 4;
      s += '<text x="0" y="' + (y + 15) + '">' + C.esc(it.l.slice(0, 22)) + '</text>';
      if (it.p) s += '<rect class="p" x="170" y="' + y + '" height="20" width="' + Math.max(1, 360 * it.p / max) + '" opacity=".55"/>';
      s += '<rect class="r" x="170" y="' + (y + 5) + '" height="10" width="' + Math.max(1, 360 * it.v / max) + '"/>';
      s += '<text x="536" y="' + (y + 15) + '">' + C.esc(C.fmt(it.v)) + '</text>';
    });
    return s + '</svg>';
  };
  function choixMois() { // liste déroulante : <input type="month"> n'existe pas dans Firefox ordinateur
    var y = new Date().getFullYear(), h = '<select id="f-mois">';
    for (var a = y + 1; a >= y - 4; a--) for (var m = 12; m >= 1; m--) {
      var k = a + '-' + ('0' + m).slice(-2);
      h += '<option value="' + k + '"' + (k === st.mois ? ' selected' : '') + '>' + C.esc(C.d(k + '-01').toLocaleDateString('fr-BE', { month: 'long', year: 'numeric' })) + '</option>';
    }
    return h + '</select>';
  }
  function cats(type) { return C.list(type === 'rev' ? db().params.catsRev : db().params.catsDep); }

  /* ---------- Formulaires ---------- */
  function editMvt(m, type) {
    var neuf = !m;
    m = m || { type: type, date: C.today(), cat: cats(type)[0] };
    var lc = cats(m.type);
    if (lc.indexOf(m.cat) < 0) lc.push(m.cat);
    C.form({
      titre: (neuf ? 'Nouveau ' : 'Modifier le ') + (m.type === 'rev' ? 'revenu' : 'mouvement (dépense)'),
      val: m,
      champs: [
        { k: 'date', l: 'Date', t: 'date', req: true },
        { k: 'lib', l: 'Libellé', req: true },
        { k: 'montant', l: 'Montant (€, positif)', t: 'money', req: true },
        { k: 'cat', l: 'Catégorie', t: 'select', o: lc },
        { k: 'compte', l: 'Compte', aide: 'ex. compte courant, carte, espèces' },
        { k: 'note', l: 'Note', t: 'textarea' }
      ],
      ok: function (v) {
        if (v.montant == null || v.montant <= 0) { alert('Le montant doit être positif (le type dépense / revenu donne le sens).'); return; }
        if (neuf) { v.id = C.uid(); v.type = m.type; db().mvts.push(v); } else Object.assign(m, v);
        C.commit();
      },
      suppr: neuf ? null : function () { db().mvts = db().mvts.filter(function (x) { return x !== m; }); C.commit(); }
    });
  }
  function editFacture(f) {
    var neuf = !f;
    f = f || { ech: C.today(), rec: 'mois', cat: 'Logement' };
    C.form({
      titre: neuf ? 'Nouvelle facture' : 'Modifier la facture',
      val: f,
      champs: [
        { k: 'lib', l: 'Libellé (fournisseur, objet)', req: true },
        { k: 'montant', l: 'Montant (€)', t: 'money', req: true },
        { k: 'ech', l: 'Échéance', t: 'date', req: true },
        { k: 'rec', l: 'Récurrence', t: 'select', o: REC },
        { k: 'cat', l: 'Catégorie de dépense', t: 'select', o: cats('dep') },
        { k: 'note', l: 'Note (référence, communication…)', t: 'textarea' }
      ],
      ok: function (v) {
        if (neuf) { v.id = C.uid(); v.payee = false; db().factures.push(v); } else Object.assign(f, v);
        C.commit();
      },
      suppr: neuf ? null : function () { db().factures = db().factures.filter(function (x) { return x !== f; }); C.commit(); }
    });
  }
  C.statutFacture = function (f) {
    if (f.payee) return 'payée';
    var j = C.diffDays(C.today(), f.ech);
    return j < 0 ? 'en retard (' + (-j) + ' j)' : j === 0 ? 'à payer aujourd\'hui' : 'à payer (J-' + j + ')';
  };
  function payer(f) {
    f.payee = true; f.payeeLe = C.today();
    var pas = { mois: 1, trimestre: 3, an: 12 }[f.rec];
    if (pas) db().factures.push({ id: C.uid(), lib: f.lib, montant: f.montant, ech: C.addMoisJour(f.ech, pas), rec: f.rec, cat: f.cat, note: f.note, payee: false });
    if (confirm('Enregistrer aussi la dépense de ' + C.fmt(f.montant) + ' dans les mouvements (date du jour) ?')) {
      db().mvts.push({ id: C.uid(), type: 'dep', date: C.today(), lib: 'Facture : ' + f.lib, montant: f.montant, cat: f.cat || 'Divers', compte: '', note: '' });
    }
    C.commit();
    if (pas) C.toast('Prochaine échéance créée : ' + C.dateCourt(C.addMoisJour(f.ech, pas)));
  }

  /* ---------- Vues ---------- */
  function ligneTotaux(t) {
    return '<div class="grid">' +
      '<div class="card"><h3>Revenus</h3><div class="big">+ ' + C.fmt(t.rev) + '</div></div>' +
      '<div class="card"><h3>Dépenses</h3><div class="big">− ' + C.fmt(t.dep) + '</div></div>' +
      '<div class="card"><h3>Différence</h3><div class="big">' + (t.rev - t.dep >= 0 ? '+ ' : '− ') + C.fmt(Math.abs(t.rev - t.dep)) + '</div></div>';
  }
  function vueMvts() {
    var t = C.totaux(st.mois), p = db().params;
    var prec = C.totaux(C.addMoisJour(st.mois + '-01', -1).slice(0, 7));
    var evo = prec.dep ? Math.round((t.dep - prec.dep) * 100 / prec.dep) : null;
    var h = '<div class="row"><label for="f-mois">Mois</label>' + choixMois() + '' +
      '<span class="spacer"></span><button type="button" class="b" data-x="dep">+ Dépense</button><button type="button" class="b" data-x="rev">+ Revenu</button>' +
      '<button type="button" class="b b2" data-x="csv">Export CSV (année ' + st.mois.slice(0, 4) + ')</button></div>';
    h += ligneTotaux(t) +
      '<div class="card"><h3>Évolution des dépenses</h3><div class="big">' + (evo == null ? '—' : (evo > 0 ? '+' : '') + evo + ' %') + '</div><small>par rapport au mois précédent</small></div>' +
      '<div class="card"><h3>Solde déclaré</h3><div class="big">' + C.fmt(p.solde) + '</div><small>' + (p.soldeDate ? 'relevé le ' + C.dateCourt(p.soldeDate) : 'à saisir depuis votre banque') +
      '</small><div class="row"><button type="button" class="b b2 mini" data-x="solde">Mettre à jour</button></div></div></div>';
    var l = db().mvts.filter(function (m) { return m.date.indexOf(st.mois) === 0; }).sort(function (a, b) { return b.date.localeCompare(a.date); });
    h += '<h3>Mouvements du mois (' + l.length + ')</h3>';
    h += l.length ? '<div class="tbl"><table><tr><th scope="col">Date</th><th scope="col">Libellé</th><th scope="col">Catégorie</th><th scope="col">Compte</th><th scope="col" class="num">Montant</th><th scope="col"><span class="sr">Actions</span></th></tr>' +
      l.map(function (m) {
        return '<tr><td>' + C.dateCourt(m.date) + '</td><td>' + C.esc(m.lib) + '</td><td>' + C.esc(m.cat) + '</td><td>' + C.esc(m.compte) +
          '</td><td class="num">' + (m.type === 'rev' ? '+ ' : '− ') + C.fmt(m.montant) + '</td><td><button type="button" class="b b2 mini" data-m="' + m.id + '">Modifier</button></td></tr>';
      }).join('') + '</table></div>' : '<p class="muted">Aucun mouvement ce mois-ci.</p>';
    var items = Object.keys(t.cats).sort(function (a, b) { return t.cats[b] - t.cats[a]; }).map(function (c) { return { l: c, v: t.cats[c] }; });
    if (items.length) h += '<h3>Dépenses par catégorie</h3>' + C.barres(items, 'Dépenses par catégorie');
    return h;
  }
  function vueBudget() {
    var t = C.totaux(st.mois), tp = 0, tr = 0;
    var h = '<div class="row"><label for="f-mois">Mois</label>' + choixMois() + '</div>' +
      '<p class="muted">Saisissez le budget mensuel prévu par catégorie (il vaut pour tous les mois).</p>' +
      '<div class="tbl"><table><tr><th scope="col">Catégorie</th><th scope="col" class="num">Prévu / mois</th><th scope="col" class="num">Réel</th><th scope="col" class="num">Écart</th><th scope="col">État</th></tr>';
    var items = [];
    cats('dep').forEach(function (c, i) {
      var p = db().budgets[c] == null ? null : db().budgets[c], r = t.cats[c] || 0;
      tp += p || 0; tr += r;
      if (p || r) items.push({ l: c, v: r, p: p || 0 });
      var etat = p == null ? '<span class="muted">pas de budget</span>' : r > p ? '<span class="badge">dépassé de ' + Math.round((r - p) * 100 / (p || 1)) + ' %</span>' : '<span class="badge ok">dans le budget</span>';
      h += '<tr><th scope="row">' + C.esc(c) + '</th><td class="num"><input id="bud-' + i + '" data-bud="' + C.esc(c) + '" inputmode="decimal" size="9" aria-label="Budget prévu ' + C.esc(c) + '" value="' + C.moneyIn(p) + '"></td><td class="num">' + C.fmt(r) +
        '</td><td class="num">' + (p == null ? '—' : (r - p > 0 ? '+ ' : '− ') + C.fmt(Math.abs(r - p))) + '</td><td>' + etat + '</td></tr>';
    });
    h += '<tr><th scope="row">Total</th><td class="num">' + C.fmt(tp) + '</td><td class="num">' + C.fmt(tr) + '</td><td class="num">' + (tr - tp > 0 ? '+ ' : '− ') + C.fmt(Math.abs(tr - tp)) + '</td><td></td></tr></table></div>';
    if (items.length) h += '<p class="muted"><small>Barre large pâle = prévu, barre fine = réel.</small></p>' + C.barres(items, 'Budget prévu et réel par catégorie');
    return h;
  }
  function vueFactures() {
    var l = db().factures.slice().sort(function (a, b) { return (a.payee - b.payee) || a.ech.localeCompare(b.ech); });
    var dues = l.filter(function (f) { return !f.payee; }).reduce(function (s, f) { return s + f.montant; }, 0);
    var h = '<div class="row"><strong>Total à payer : ' + C.fmt(dues) + '</strong><span class="spacer"></span><button type="button" class="b" data-x="fact">+ Facture</button></div>';
    h += l.length ? '<div class="tbl"><table><tr><th scope="col">Échéance</th><th scope="col">Libellé</th><th scope="col" class="num">Montant</th><th scope="col">Récurrence</th><th scope="col">Statut</th><th scope="col">Actions</th></tr>' +
      l.map(function (f) {
        var s = C.statutFacture(f);
        return '<tr><td>' + C.dateCourt(f.ech) + '</td><td>' + C.esc(f.lib) + '</td><td class="num">' + C.fmt(f.montant) + '</td><td>' +
          C.esc((REC.find(function (r) { return r[0] === f.rec; }) || ['', ''])[1]) + '</td><td>' + (f.payee ? '<span class="badge ok">' : '<span class="badge">') + C.esc(s) + '</span></td><td>' +
          (f.payee ? '' : '<button type="button" class="b mini" data-pay="' + f.id + '">Payée</button> ') +
          '<button type="button" class="b b2 mini" data-f="' + f.id + '">Modifier</button></td></tr>';
      }).join('') + '</table></div>' : '<p class="muted">Aucune facture enregistrée.</p>';
    return h + '<p class="muted"><small>Les factures non payées apparaissent dans le tableau de bord et dans l\'export agenda (.ics) de l\'onglet Alertes.</small></p>';
  }
  function vueAnnuel() {
    var an = String(st.an), tot = C.totaux(an), mois = 0;
    var h = '<div class="row"><label for="f-an">Année</label><input type="number" id="f-an" inputmode="numeric" min="2000" max="2100" value="' + an + '"><span class="spacer"></span><button type="button" class="b b2" data-x="csv">Export CSV ' + an + '</button></div>';
    h += ligneTotaux(tot) + '</div><h3>Mois par mois</h3><div class="tbl"><table><tr><th scope="col">Mois</th><th scope="col" class="num">Revenus</th><th scope="col" class="num">Dépenses</th><th scope="col" class="num">Différence</th></tr>';
    for (var m = 1; m <= 12; m++) {
      var k = an + '-' + ('0' + m).slice(-2), t = C.totaux(k);
      if (t.rev || t.dep) mois++;
      h += '<tr><th scope="row">' + C.esc(C.d(k + '-01').toLocaleDateString('fr-BE', { month: 'long' })) + '</th><td class="num">' + C.fmt(t.rev) + '</td><td class="num">' + C.fmt(t.dep) +
        '</td><td class="num">' + (t.rev - t.dep >= 0 ? '+ ' : '− ') + C.fmt(Math.abs(t.rev - t.dep)) + '</td></tr>';
    }
    h += '</table></div><p>Moyenne mensuelle des dépenses (sur ' + mois + ' mois renseigné(s)) : <strong>' + (mois ? C.fmt(Math.round(tot.dep / mois)) : '—') + '</strong></p>';
    var items = Object.keys(tot.cats).sort(function (a, b) { return tot.cats[b] - tot.cats[a]; }).map(function (c) { return { l: c, v: tot.cats[c] }; });
    if (items.length) h += '<h3>Dépenses de l\'année par catégorie</h3>' + C.barres(items, 'Dépenses annuelles par catégorie');
    return h;
  }

  /* ---------- Épargne, simulations, crédit : calculs indicatifs, taux saisis par Pascal ---------- */
  C.tauxMensuel = function (tauxAnnuelPct, methode) { // 'equiv' : taux mensuel équivalent (usage belge pour le TAEG) ; 'simple' : taux annuel ÷ 12
    var t = tauxAnnuelPct / 100;
    return methode === 'simple' ? t / 12 : Math.pow(1 + t, 1 / 12) - 1;
  };
  C.valeurFuture = function (capital, versement, tauxAnnuelPct, mois) { // centimes ; versement en fin de mois
    var i = C.tauxMensuel(tauxAnnuelPct, 'equiv'), k = Math.pow(1 + i, mois);
    return Math.round(i ? capital * k + versement * (k - 1) / i : capital + versement * mois);
  };
  C.mensualite = function (montant, tauxAnnuelPct, mois, methode) {
    var i = C.tauxMensuel(tauxAnnuelPct, methode);
    return Math.round(i ? montant * i / (1 - Math.pow(1 + i, -mois)) : montant / mois);
  };
  C.amortissement = function (montant, tauxAnnuelPct, mois, methode) { // la dernière mensualité absorbe les arrondis
    var i = C.tauxMensuel(tauxAnnuelPct, methode), m = C.mensualite(montant, tauxAnnuelPct, mois, methode), reste = montant, out = [];
    for (var k = 1; k <= mois; k++) {
      var int = Math.round(reste * i), cap = k === mois ? reste : Math.min(reste, m - int);
      reste -= cap;
      out.push({ k: k, mensualite: cap + int, interets: int, capital: cap, reste: reste });
    }
    return out;
  };
  C.moisEntre = function (a, b) { var x = C.d(a), y = C.d(b); return (y.getFullYear() - x.getFullYear()) * 12 + y.getMonth() - x.getMonth() + (y.getDate() >= x.getDate() ? 0 : -1); };

  function editObjectif(o) {
    var neuf = !o;
    o = o || { deja: 0 };
    C.form({
      titre: neuf ? 'Nouvel objectif d\'épargne' : 'Modifier l\'objectif',
      val: o,
      champs: [
        { k: 'nom', l: 'Objectif (ex. voiture, toiture, vacances)', req: true },
        { k: 'cible', l: 'Montant visé (€)', t: 'money', req: true },
        { k: 'deja', l: 'Déjà mis de côté (€)', t: 'money', aide: 'Recopiez le montant réel de votre compte épargne.' },
        { k: 'date', l: 'À atteindre pour le', t: 'date' }
      ],
      ok: function (v) {
        if (!(v.cible > 0)) { alert('Le montant visé doit être positif.'); return; }
        v.deja = v.deja || 0;
        if (neuf) { v.id = C.uid(); db().epargne.push(v); } else Object.assign(o, v);
        C.commit();
      },
      suppr: neuf ? null : function () { db().epargne = db().epargne.filter(function (x) { return x !== o; }); C.commit(); }
    });
  }
  function vueEpargne() {
    var l = db().epargne, auj = C.today();
    var h = '<div class="row"><span class="spacer"></span><button type="button" class="b" data-x="obj">+ Objectif</button></div>';
    if (!l.length) return h + '<p class="muted">Aucun objectif d\'épargne. Ajoutez-en un : le Cabinet calcule ce qu\'il faut mettre de côté chaque mois.</p>';
    return h + '<div class="grid">' + l.map(function (o) {
      var reste = Math.max(0, o.cible - o.deja), pct = Math.min(100, Math.round(o.deja * 100 / o.cible));
      var mois = o.date ? C.moisEntre(auj, o.date) : null;
      var par = reste === 0 ? 'Objectif atteint.' : mois == null ? 'Pas de date : ajoutez-en une pour obtenir le montant mensuel.' :
        mois <= 0 ? 'Date dépassée : il manque ' + C.fmt(reste) + '.' : 'À mettre de côté : <strong>' + C.esc(C.fmt(Math.ceil(reste / mois))) + ' par mois</strong> pendant ' + mois + ' mois.';
      return '<div class="card"><h3>' + C.esc(o.nom) + '</h3><p>' + C.esc(C.fmt(o.deja)) + ' sur ' + C.esc(C.fmt(o.cible)) + ' (' + pct + ' %)' + (o.date ? ', pour le ' + C.dateCourt(o.date) : '') + '</p>' +
        '<div class="jauge" role="img" aria-label="' + pct + ' % atteint"><span style="width:' + pct + '%"></span></div>' +
        '<p>' + (reste ? 'Reste : ' + C.esc(C.fmt(reste)) + '. ' : '') + par + '</p><div class="row"><button type="button" class="b b2 mini" data-obj="' + o.id + '">Modifier</button></div></div>';
    }).join('') + '</div>';
  }
  function champ(id, lab, val, aide) {
    return '<p><label for="' + id + '">' + lab + '</label><br><input id="' + id + '" inputmode="decimal" value="' + C.esc(val) + '">' + (aide ? '<br><small>' + aide + '</small>' : '') + '</p>';
  }
  function nombre(s) { var n = Number(String(s).replace(',', '.')); return isFinite(n) ? n : NaN; }
  function vueSimu() {
    var x = st.sim, cap = C.parseMoney(x.capital) || 0, ver = C.parseMoney(x.versement) || 0, t = nombre(x.taux), ans = nombre(x.ans);
    var h = '<div class="grid"><div class="card"><h3>Épargne régulière</h3>' + champ('sim-capital', 'Capital de départ (€)', x.capital) + champ('sim-versement', 'Versement mensuel (€)', x.versement) +
      champ('sim-taux', 'Taux annuel (%)', x.taux, 'Le taux réel de votre compte ou placement, saisi par vous.') + champ('sim-ans', 'Durée (années)', x.ans) + '</div>';
    if (isNaN(t) || isNaN(ans) || ans <= 0 || ans > 60 || Number.isNaN(cap) || Number.isNaN(ver)) {
      h += '<div class="card"><p class="avert">Valeurs à corriger : taux en %, durée entre 1 et 60 ans.</p></div></div>';
    } else {
      var n = Math.round(ans * 12), fv = C.valeurFuture(cap, ver, t, n), verse = cap + ver * n;
      h += '<div class="card"><h3>Résultat indicatif</h3><p>Total versé : <strong>' + C.fmt(verse) + '</strong><br>Intérêts : <strong>' + C.fmt(fv - verse) + '</strong><br>Valeur finale : <span class="big">' + C.fmt(fv) + '</span></p>' +
        '<p class="muted"><small>Intérêts capitalisés chaque mois au taux équivalent, versements en fin de mois. Hors frais, fiscalité (précompte mobilier) et variations du taux.</small></p></div></div>' +
        '<details><summary>Année par année</summary><div class="tbl"><table><tr><th scope="col">Année</th><th scope="col" class="num">Versé</th><th scope="col" class="num">Valeur</th></tr>' +
        Array.apply(null, Array(Math.min(Math.ceil(ans), 60))).map(function (_, k) {
          var m = Math.min((k + 1) * 12, n);
          return '<tr><th scope="row">' + (k + 1) + '</th><td class="num">' + C.fmt(cap + ver * m) + '</td><td class="num">' + C.fmt(C.valeurFuture(cap, ver, t, m)) + '</td></tr>';
        }).join('') + '</table></div></details>';
    }
    var p = db().params, fin = C.ymd(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0));
    var dues = db().factures.filter(function (f) { return !f.payee && f.ech <= fin; }).reduce(function (s, f) { return s + f.montant; }, 0);
    h += '<h3>Projection de fin de mois</h3>' + (p.solde == null ? '<p class="muted">Saisissez d\'abord votre solde déclaré (Mouvements → Solde déclaré).</p>' :
      '<p>Solde déclaré ' + C.fmt(p.solde) + (p.soldeDate ? ' (au ' + C.dateCourt(p.soldeDate) + ')' : '') + ' − factures ouvertes jusqu\'au ' + C.dateCourt(fin) + ' ' + C.fmt(dues) +
      ' = <strong>' + C.fmt(p.solde - dues) + '</strong></p><p class="muted"><small>Sans les dépenses courantes à venir, que le Cabinet ne devine pas.</small></p>');
    return h;
  }
  function vueCredit() {
    var x = st.cr, m = C.parseMoney(x.montant), t = nombre(x.taux), n = Math.round(nombre(x.mois));
    var h = '<div class="grid"><div class="card"><h3>Crédit</h3>' + champ('cr-montant', 'Montant emprunté (€)', x.montant) +
      champ('cr-taux', 'TAEG ou taux annuel (%)', x.taux, 'Recopiez le taux de l\'offre.') + champ('cr-mois', 'Durée (mois)', x.mois) +
      '<p><label for="cr-methode">Calcul du taux mensuel</label><br><select id="cr-methode"><option value="equiv"' + (x.methode === 'equiv' ? ' selected' : '') + '>Taux équivalent (usage belge pour le TAEG)</option>' +
      '<option value="simple"' + (x.methode === 'simple' ? ' selected' : '') + '>Taux annuel ÷ 12</option></select></p></div>';
    if (!(m > 0) || isNaN(t) || t < 0 || !(n >= 1 && n <= 480)) return h + '<div class="card"><p class="avert">Valeurs à corriger : montant positif, taux en %, durée de 1 à 480 mois.</p></div></div>';
    var tab = C.amortissement(m, t, n, x.methode), tot = tab.reduce(function (s, r) { return s + r.mensualite; }, 0);
    h += '<div class="card"><h3>Résultat indicatif</h3><p>Mensualité : <span class="big">' + C.fmt(tab[0].mensualite) + '</span></p><p>Total remboursé : <strong>' + C.fmt(tot) + '</strong><br>Coût des intérêts : <strong>' + C.fmt(tot - m) + '</strong></p>' +
      '<p class="muted"><small>Seule l\'offre de crédit du prêteur fait foi (assurance solde restant dû et frais non compris). Ce calcul n\'est pas un conseil financier.</small></p></div></div>' +
      '<details><summary>Tableau d\'amortissement (' + n + ' mois)</summary><div class="tbl"><table><tr><th scope="col">Mois</th><th scope="col" class="num">Mensualité</th><th scope="col" class="num">Intérêts</th><th scope="col" class="num">Capital</th><th scope="col" class="num">Reste dû</th></tr>' +
      tab.map(function (r) { return '<tr><th scope="row">' + r.k + '</th><td class="num">' + C.fmt(r.mensualite) + '</td><td class="num">' + C.fmt(r.interets) + '</td><td class="num">' + C.fmt(r.capital) + '</td><td class="num">' + C.fmt(r.reste) + '</td></tr>'; }).join('') +
      '</table></div></details>';
    return h;
  }

  C.mods.finances = {
    render: function (el) {
      el.innerHTML = '<h2>Finances</h2><div class="row" role="group" aria-label="Rubrique">' +
        SOUS.map(function (s) { return '<button type="button" class="b b2" data-sous="' + s[0] + '" aria-pressed="' + (st.sous === s[0]) + '">' + s[1] + '</button>'; }).join('') +
        '</div>' + { mvts: vueMvts, budget: vueBudget, factures: vueFactures, annuel: vueAnnuel, epargne: vueEpargne, simu: vueSimu, credit: vueCredit }[st.sous]() +
        '<p class="muted"><small>Les calculs sont indicatifs et ne constituent pas un conseil financier.</small></p>';
    }
  };

  var panel = document.getElementById('finances');
  panel.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    var a, find = function (l, id) { return l.find(function (x) { return x.id === id; }); };
    if ((a = b.getAttribute('data-sous'))) { st.sous = a; C.render(); }
    else if ((a = b.getAttribute('data-m'))) editMvt(find(db().mvts, a));
    else if ((a = b.getAttribute('data-f'))) editFacture(find(db().factures, a));
    else if ((a = b.getAttribute('data-pay'))) payer(find(db().factures, a));
    else if ((a = b.getAttribute('data-obj'))) editObjectif(find(db().epargne, a));
    else if ((a = b.getAttribute('data-x'))) {
      if (a === 'dep' || a === 'rev') editMvt(null, a);
      else if (a === 'fact') editFacture(null);
      else if (a === 'obj') editObjectif(null);
      else if (a === 'solde') C.form({
        titre: 'Solde déclaré', val: { solde: db().params.solde, soldeDate: db().params.soldeDate || C.today() },
        intro: 'Recopiez le solde affiché par votre banque. Le Cabinet ne le calcule pas et ne le devine pas.',
        champs: [{ k: 'solde', l: 'Solde (€)', t: 'money' }, { k: 'soldeDate', l: 'Date du relevé', t: 'date' }],
        ok: function (v) { db().params.solde = v.solde; db().params.soldeDate = v.soldeDate; C.commit(); }
      });
      else if (a === 'csv') {
        var an = st.sous === 'annuel' ? String(st.an) : st.mois.slice(0, 4);
        var rows = [['Date', 'Type', 'Libellé', 'Catégorie', 'Compte', 'Montant (EUR)', 'Note']];
        db().mvts.filter(function (m) { return m.date.indexOf(an) === 0; }).sort(function (x, y) { return x.date.localeCompare(y.date); }).forEach(function (m) {
          rows.push([m.date, m.type === 'rev' ? 'Revenu' : 'Dépense', m.lib, m.cat, m.compte, (m.type === 'rev' ? '' : '-') + C.moneyIn(m.montant), m.note]);
        });
        C.download('cabinet-mouvements-' + an + '.csv', C.csv(rows), 'text/csv;charset=utf-8');
      }
    }
  });
  panel.addEventListener('change', function (e) {
    var t = e.target, c = t.getAttribute('data-bud');
    if (t.id === 'f-mois' && t.value) { st.mois = t.value; C.render(); }
    else if (t.id === 'f-an' && t.value) { st.an = +t.value; C.render(); }
    else if (/^sim-/.test(t.id)) { st.sim[t.id.slice(4)] = t.value; C.render(); }
    else if (/^cr-/.test(t.id)) { st.cr[t.id.slice(3)] = t.value; C.render(); }
    else if (c !== null) {
      var v = C.parseMoney(t.value);
      if (Number.isNaN(v)) { alert('Montant illisible : « ' + t.value + ' »'); return; }
      if (v == null) delete db().budgets[c]; else db().budgets[c] = v;
      C.commit();
    }
  });
})();
