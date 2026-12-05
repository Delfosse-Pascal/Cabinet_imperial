/* =========================================================
   Agenda & tâches — vues jour, semaine, mois, année, liste
   ========================================================= */
(function () {
  var db = function () { return C.db; };
  var VUES = [['jour', 'Jour'], ['semaine', 'Semaine'], ['mois', 'Mois'], ['an', 'Année'], ['liste', 'Liste']];
  var st = { vue: innerWidth < 700 ? 'liste' : 'mois', cur: C.today() };
  var REC = [['non', 'aucune'], ['jour', 'chaque jour'], ['semaine', 'chaque semaine'], ['mois', 'chaque mois'], ['an', 'chaque année']];
  var RAPPEL = [['', 'aucun'], ['0', 'à l\'heure'], ['10', '10 min avant'], ['30', '30 min avant'], ['60', '1 h avant'], ['1440', '1 jour avant']];
  var CATS = ['Rendez-vous', 'Personnel', 'Travail', 'Santé', 'Administratif', 'Famille', 'Autre'];
  var JN = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

  /* L'événement a-t-il lieu ce jour-là ? (récurrence calculée jour par jour : le 31 saute les mois courts) */
  C.occurs = function (ev, s) {
    if (s < ev.date || (ev.recFin && s > ev.recFin)) return false;
    if (s === ev.date) return true;
    var a = C.d(ev.date), b = C.d(s);
    switch (ev.rec) {
      case 'jour': return true;
      case 'semaine': return C.diffDays(ev.date, s) % 7 === 0;
      case 'mois': return a.getDate() === b.getDate();
      case 'an': return a.getDate() === b.getDate() && a.getMonth() === b.getMonth();
    }
    return false;
  };
  C.dayItems = function (s) {
    return {
      ev: db().events.filter(function (e) { return C.occurs(e, s); })
        .sort(function (a, b) { return (a.debut || '').localeCompare(b.debut || ''); }),
      tk: db().tasks.filter(function (t) { return t.ech === s; })
    };
  };
  function lundi(s) { var x = C.d(s), j = (x.getDay() + 6) % 7; return C.addDays(s, -j); }
  function addMois(s, n) { var x = C.d(s); return C.ymd(new Date(x.getFullYear(), x.getMonth() + n, 1)); }

  /* ---------- Formulaires ---------- */
  C.editEvent = function (ev, date) {
    var neuf = !ev;
    ev = ev || { date: date || st.cur, rec: 'non', cat: 'Rendez-vous', rappel: null };
    C.form({
      titre: neuf ? 'Nouvel événement' : 'Modifier l\'événement',
      val: Object.assign({}, ev, { rappel: ev.rappel == null ? '' : String(ev.rappel) }),
      champs: [
        { k: 'titre', l: 'Titre', req: true },
        { k: 'date', l: 'Date (1re occurrence)', t: 'date', req: true },
        { k: 'debut', l: 'Début', t: 'time' },
        { k: 'fin', l: 'Fin', t: 'time' },
        { k: 'lieu', l: 'Lieu' },
        { k: 'cat', l: 'Catégorie', t: 'select', o: CATS },
        { k: 'rappel', l: 'Rappel', t: 'select', o: RAPPEL, aide: 'Notification sur cet appareil, page ouverte (voir l\'onglet Alertes).' },
        { k: 'rec', l: 'Récurrence', t: 'select', o: REC },
        { k: 'recFin', l: 'Fin de la récurrence (facultatif)', t: 'date' },
        { k: 'note', l: 'Note', t: 'textarea' }
      ],
      ok: function (v) {
        v.rappel = v.rappel === '' ? null : +v.rappel;
        if (v.fin && v.debut && v.fin < v.debut) { alert('La fin est avant le début.'); return; }
        if (neuf) { v.id = C.uid(); db().events.push(v); } else Object.assign(ev, v);
        C.commit();
      },
      suppr: neuf ? null : function () { db().events = db().events.filter(function (e) { return e !== ev; }); C.commit(); }
    });
  };
  C.editTask = function (t, date) {
    var neuf = !t;
    t = t || { prio: 'normale', statut: 'à faire', ech: date || '' };
    C.form({
      titre: neuf ? 'Nouvelle tâche' : 'Modifier la tâche',
      val: t,
      champs: [
        { k: 'titre', l: 'Tâche', req: true },
        { k: 'prio', l: 'Priorité', t: 'select', o: ['haute', 'normale', 'basse'] },
        { k: 'ech', l: 'Échéance', t: 'date' },
        { k: 'estim', l: 'Durée estimée (minutes)', t: 'number' },
        { k: 'reel', l: 'Durée réelle (minutes)', t: 'number', aide: 'Sert à comparer le prévu et le réel.' },
        { k: 'statut', l: 'Statut', t: 'select', o: ['à faire', 'en cours', 'fait'] },
        { k: 'note', l: 'Note / sous-tâches', t: 'textarea' }
      ],
      ok: function (v) {
        if (neuf) { v.id = C.uid(); db().tasks.push(v); } else Object.assign(t, v);
        C.commit();
      },
      suppr: neuf ? null : function () { db().tasks = db().tasks.filter(function (x) { return x !== t; }); C.commit(); }
    });
  };

  /* ---------- Rendu des éléments ---------- */
  function itemsHTML(s, max) {
    var it = C.dayItems(s), h = '', n = 0;
    it.ev.forEach(function (e) {
      if (max && n++ >= max) return;
      h += '<button type="button" class="it" data-ev="' + e.id + '">' + C.esc((e.debut ? e.debut + ' ' : '') + e.titre) + '</button>';
    });
    it.tk.forEach(function (t) {
      if (max && n++ >= max) return;
      h += '<button type="button" class="it tache' + (t.statut === 'fait' ? ' fait' : '') + '" data-tk="' + t.id + '">☐ ' + C.esc(t.titre) + '</button>';
    });
    var tot = it.ev.length + it.tk.length;
    if (max && tot > max) h += '<button type="button" class="it" data-jour="' + s + '">+ ' + (tot - max) + ' autre(s)</button>';
    return h;
  }
  function vueMois() {
    var debut = lundi(C.ymd(new Date(C.d(st.cur).getFullYear(), C.d(st.cur).getMonth(), 1)));
    var m = C.d(st.cur).getMonth(), auj = C.today(), h = '<div class="cal-mois">';
    JN.forEach(function (j) { h += '<div class="jn" aria-hidden="true">' + j + '</div>'; });
    for (var i = 0; i < 42; i++) {
      var s = C.addDays(debut, i), x = C.d(s);
      if (i === 35 && x.getMonth() !== m) break; // 5 semaines suffisent
      h += '<div class="j' + (x.getMonth() !== m ? ' hors' : '') + (s === auj ? ' auj' : '') + '">' +
        '<button type="button" class="num" data-jour="' + s + '" aria-label="' + C.esc(C.dateLong(s)) + '">' + x.getDate() + '</button>' +
        itemsHTML(s, 3) + '</div>';
    }
    return h + '</div>';
  }
  function vueSemaine() {
    var l = lundi(st.cur), auj = C.today(), h = '<div class="cal-sem">';
    for (var i = 0; i < 7; i++) {
      var s = C.addDays(l, i);
      h += '<div class="j' + (s === auj ? ' auj' : '') + '"><button type="button" class="num" data-jour="' + s + '">' +
        C.esc(C.d(s).toLocaleDateString('fr-BE', { weekday: 'short', day: 'numeric', month: 'short' })) + '</button>' + itemsHTML(s) + '</div>';
    }
    return h + '</div>';
  }
  function vueJour() {
    var it = C.dayItems(st.cur), h = '';
    h += '<h3>Rendez-vous</h3>' + (it.ev.length ? '<ul>' + it.ev.map(function (e) {
      return '<li><button type="button" class="it" data-ev="' + e.id + '">' + C.esc((e.debut || '—') + (e.fin ? '–' + e.fin : '') + ' · ' + e.titre + (e.lieu ? ' (' + e.lieu + ')' : '')) + '</button></li>';
    }).join('') + '</ul>' : '<p class="muted">Aucun rendez-vous.</p>');
    h += '<h3>Tâches à échéance ce jour</h3>' + (it.tk.length ? '<ul>' + it.tk.map(function (t) {
      return '<li><button type="button" class="it tache' + (t.statut === 'fait' ? ' fait' : '') + '" data-tk="' + t.id + '">' + C.esc(t.titre + (t.estim ? ' (' + t.estim + ' min)' : '')) + '</button></li>';
    }).join('') + '</ul>' : '<p class="muted">Aucune tâche.</p>');
    return h;
  }
  function vueAn() {
    var an = C.d(st.cur).getFullYear(), auj = C.today(), h = '<div class="cal-an">';
    for (var m = 0; m < 12; m++) {
      var p = C.ymd(new Date(an, m, 1)), deb = lundi(p);
      h += '<div class="card"><table><caption><button type="button" class="b b2 mini" data-mois="' + p + '">' +
        C.esc(C.d(p).toLocaleDateString('fr-BE', { month: 'long' })) + '</button></caption><tr>' +
        JN.map(function (j) { return '<th scope="col">' + j + '</th>'; }).join('') + '</tr>';
      for (var i = 0; i < 42; i++) {
        var s = C.addDays(deb, i), x = C.d(s);
        if (i % 7 === 0) { if (i >= 35 && x.getMonth() !== m) break; h += '<tr>'; }
        if (x.getMonth() !== m) { h += '<td></td>'; continue; }
        var it = C.dayItems(s), occ = it.ev.length + it.tk.length;
        h += '<td class="' + (occ ? 'occ' : '') + '"><button type="button" data-jour="' + s + '" aria-label="' + C.esc(C.dateLong(s) + (occ ? ', ' + occ + ' élément(s)' : '')) + '"' +
          (s === auj ? ' style="outline:2px solid var(--or)"' : '') + '>' + x.getDate() + '</button></td>';
      }
      h += '</table></div>';
    }
    return h + '</div>';
  }
  function vueListe() {
    var h = '', vide = true;
    for (var i = 0; i < 60; i++) {
      var s = C.addDays(st.cur, i), it = C.dayItems(s);
      if (!it.ev.length && !it.tk.length) continue;
      vide = false;
      h += '<h3>' + C.esc(C.dateLong(s)) + '</h3>' + itemsHTML(s);
    }
    if (vide) h += '<p class="muted">Rien de prévu sur les 60 prochains jours.</p>';
    var sans = db().tasks.filter(function (t) { return !t.ech && t.statut !== 'fait'; });
    if (sans.length) h += '<h3>Tâches sans échéance</h3>' + sans.map(function (t) {
      return '<button type="button" class="it tache" data-tk="' + t.id + '">☐ ' + C.esc(t.titre) + '</button>';
    }).join('');
    return h;
  }
  function libelle() {
    var x = C.d(st.cur);
    switch (st.vue) {
      case 'jour': return C.dateLong(st.cur);
      case 'semaine': var l = lundi(st.cur); return 'Semaine ' + C.isoWeek(C.d(l)) + ' — du ' + C.dateCourt(l) + ' au ' + C.dateCourt(C.addDays(l, 6));
      case 'mois': return x.toLocaleDateString('fr-BE', { month: 'long', year: 'numeric' });
      case 'an': return String(x.getFullYear());
      default: return '60 jours à partir du ' + C.dateCourt(st.cur);
    }
  }
  function deplacer(n) {
    if (st.vue === 'jour') st.cur = C.addDays(st.cur, n);
    else if (st.vue === 'semaine') st.cur = C.addDays(st.cur, 7 * n);
    else if (st.vue === 'mois') st.cur = addMois(st.cur, n);
    else if (st.vue === 'an') st.cur = C.ymd(new Date(C.d(st.cur).getFullYear() + n, 0, 1));
    else st.cur = C.addDays(st.cur, 30 * n);
    C.render();
  }

  function tachesHTML() {
    var auj = C.today(), ordre = { haute: 0, normale: 1, basse: 2 };
    var ouv = db().tasks.filter(function (t) { return t.statut !== 'fait'; }).sort(function (a, b) {
      return (ordre[a.prio] - ordre[b.prio]) || (a.ech || '9').localeCompare(b.ech || '9');
    });
    var faites = db().tasks.filter(function (t) { return t.statut === 'fait'; });
    function ligne(t) {
      var retard = t.ech && t.ech < auj && t.statut !== 'fait';
      return '<tr><td>' + C.esc(t.titre) + '</td><td>' + C.esc(t.prio) + '</td><td>' + C.dateCourt(t.ech) +
        (retard ? ' <span class="badge">en retard</span>' : '') + '</td><td class="num">' + (t.estim != null ? t.estim + ' min' : '—') +
        '</td><td class="num">' + (t.reel != null ? t.reel + ' min' : '—') + '</td><td>' + C.esc(t.statut) + '</td><td>' +
        (t.statut !== 'fait' ? '<button type="button" class="b mini" data-fait="' + t.id + '">Fait</button> ' : '') +
        '<button type="button" class="b b2 mini" data-tk="' + t.id + '">Modifier</button></td></tr>';
    }
    var tete = '<tr><th scope="col">Tâche</th><th scope="col">Priorité</th><th scope="col">Échéance</th><th scope="col" class="num">Estimé</th><th scope="col" class="num">Réel</th><th scope="col">Statut</th><th scope="col">Actions</th></tr>';
    return '<h3>Tâches ouvertes (' + ouv.length + ')</h3>' +
      (ouv.length ? '<div class="tbl"><table>' + tete + ouv.map(ligne).join('') + '</table></div>' : '<p class="muted">Aucune tâche ouverte.</p>') +
      (faites.length ? '<details><summary>Tâches faites (' + faites.length + ')</summary><div class="tbl"><table>' + tete + faites.map(ligne).join('') + '</table></div></details>' : '');
  }

  C.mods.agenda = {
    render: function (el) {
      var h = '<h2>Agenda &amp; tâches</h2><div class="row" role="group" aria-label="Vue">' +
        VUES.map(function (v) { return '<button type="button" class="b b2" data-vue="' + v[0] + '" aria-pressed="' + (st.vue === v[0]) + '">' + v[1] + '</button>'; }).join('') +
        '<span class="spacer"></span><button type="button" class="b" data-new="ev">+ Événement</button><button type="button" class="b" data-new="tk">+ Tâche</button></div>' +
        '<div class="row"><button type="button" class="b b2" data-nav="-1" aria-label="Période précédente">‹</button>' +
        '<button type="button" class="b b2" data-nav="0">Aujourd\'hui</button>' +
        '<button type="button" class="b b2" data-nav="1" aria-label="Période suivante">›</button>' +
        '<strong aria-live="polite">' + C.esc(libelle()) + '</strong></div>' +
        '<p class="muted"><small>Clavier : ← → période, T aujourd\'hui, N nouvel événement.</small></p>';
      h += { jour: vueJour, semaine: vueSemaine, mois: vueMois, an: vueAn, liste: vueListe }[st.vue]();
      h += tachesHTML();
      el.innerHTML = h;
    }
  };

  var panel = document.getElementById('agenda');
  panel.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    var a;
    if ((a = b.getAttribute('data-vue'))) { st.vue = a; C.render(); }
    else if ((a = b.getAttribute('data-nav')) !== null) { if (a === '0') { st.cur = C.today(); C.render(); } else deplacer(+a); }
    else if ((a = b.getAttribute('data-jour'))) { st.cur = a; st.vue = 'jour'; C.render(); }
    else if ((a = b.getAttribute('data-mois'))) { st.cur = a; st.vue = 'mois'; C.render(); }
    else if ((a = b.getAttribute('data-ev'))) C.editEvent(C.db.events.find(function (x) { return x.id === a; }));
    else if ((a = b.getAttribute('data-tk'))) C.editTask(C.db.tasks.find(function (x) { return x.id === a; }));
    else if ((a = b.getAttribute('data-new'))) (a === 'ev' ? C.editEvent : C.editTask)(null, st.vue === 'jour' ? st.cur : '');
    else if ((a = b.getAttribute('data-fait'))) {
      var t = C.db.tasks.find(function (x) { return x.id === a; });
      if (t.reel == null) {
        var r = prompt('Durée réelle en minutes (laisser vide si inconnue) :', t.estim != null ? t.estim : '');
        if (r === null) return;
        if (r.trim() !== '' && isFinite(+r)) t.reel = +r;
      }
      t.statut = 'fait'; t.faitLe = C.today();
      C.commit();
    }
  });
  panel.addEventListener('keydown', function (e) {
    if (e.target.closest('input, select, textarea') || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'ArrowLeft') deplacer(-1);
    else if (e.key === 'ArrowRight') deplacer(1);
    else if (e.key === 't' || e.key === 'T') { st.cur = C.today(); C.render(); }
    else if (e.key === 'n' || e.key === 'N') C.editEvent(null);
    else return;
    e.preventDefault();
  });
})();
