/* =========================================================
   Temps — disponible, prévu / réel, surcharge, suggestion de créneaux
   Le Cabinet propose ; il ne déplace jamais rien tout seul.
   ========================================================= */
(function () {
  var db = function () { return C.db; };
  var JOURS = 7, HORIZON = 14;

  C.hm = function (s) { var m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };
  C.hhmm = function (min) { return ('0' + Math.floor(min / 60)).slice(-2) + ':' + ('0' + (min % 60)).slice(-2); };
  C.duree = function (min) {
    min = Math.round(min);
    if (min < 60) return min + ' min';
    return Math.floor(min / 60) + ' h' + (min % 60 ? ' ' + ('0' + (min % 60)).slice(-2) : '');
  };
  function fusion(l) { // intervalles [a, b] triés et fusionnés
    l = l.filter(function (x) { return x[1] > x[0]; }).sort(function (x, y) { return x[0] - y[0]; });
    var out = [];
    l.forEach(function (x) { var d = out[out.length - 1]; if (d && x[0] <= d[1]) d[1] = Math.max(d[1], x[1]); else out.push([x[0], x[1]]); });
    return out;
  }
  C.blocs = function (txt) { // « 12:00-13:00, 19:00-20:00 »
    return String(txt || '').split(',').map(function (b) {
      var p = b.trim().split('-'); return [C.hm(p[0] && p[0].trim()), C.hm(p[1] && p[1].trim())];
    }).filter(function (x) { return x[0] != null && x[1] != null && x[1] > x[0]; });
  };

  /* Temps libre d'un jour : plage déclarée − blocs protégés − rendez-vous.
     Un rendez-vous sans heure de fin compte 1 h (affiché comme tel) ; sans heure de début, il n'occupe pas de créneau. */
  C.libre = function (s, depuis) {
    var p = db().params, deb = C.hm(p.dispoDebut), fin = C.hm(p.dispoFin);
    if (deb == null || fin == null || fin <= deb) return null;
    if (depuis != null) deb = Math.max(deb, depuis);
    var sansFin = 0, occ = C.blocs(p.blocs);
    C.dayItems(s).ev.forEach(function (e) {
      var a = C.hm(e.debut); if (a == null) return;
      var b = C.hm(e.fin); if (b == null || b <= a) { b = a + 60; sansFin++; }
      occ.push([a, b]);
    });
    occ = fusion(occ.map(function (x) { return [Math.max(x[0], deb), Math.min(x[1], fin)]; }));
    var libres = [], t = deb;
    occ.forEach(function (x) { if (x[0] > t) libres.push([t, x[0]]); t = Math.max(t, x[1]); });
    if (fin > t) libres.push([t, fin]);
    return { libres: libres, dispo: libres.reduce(function (n, x) { return n + x[1] - x[0]; }, 0), sansFin: sansFin };
  };

  /* Facteur prévu / réel, sur les tâches terminées où les deux durées sont connues */
  C.facteurTemps = function () {
    var l = db().tasks.filter(function (t) { return t.statut === 'fait' && t.estim > 0 && t.reel > 0; });
    var e = l.reduce(function (n, t) { return n + t.estim; }, 0), r = l.reduce(function (n, t) { return n + t.reel; }, 0);
    return { n: l.length, f: l.length >= 3 ? r / e : 1, fiable: l.length >= 3 };
  };
  function planifiee(t) { return db().events.some(function (e) { return e.tache === t.id; }); } // déjà bloquée dans l'agenda : son temps est compté comme rendez-vous

  /* Charge et surcharge sur 7 jours, en cumul : une tâche due jeudi peut être faite lundi */
  C.charge = function () {
    var auj = C.today(), f = C.facteurTemps().f, maint = new Date(), mn = maint.getHours() * 60 + maint.getMinutes();
    var jours = [], cumC = 0, cumD = 0, sansDuree = [];
    for (var i = 0; i < JOURS; i++) {
      var s = C.addDays(auj, i), lib = C.libre(s, i === 0 ? mn : null);
      var tk = db().tasks.filter(function (t) { return t.statut !== 'fait' && t.ech && (i === 0 ? t.ech <= s : t.ech === s) && !planifiee(t); });
      var ch = 0;
      tk.forEach(function (t) { if (t.estim > 0) ch += t.estim * f; else sansDuree.push(t); });
      cumC += ch; cumD += lib ? lib.dispo : 0;
      jours.push({ s: s, dispo: lib ? lib.dispo : null, sansFin: lib ? lib.sansFin : 0, charge: Math.round(ch), cumC: Math.round(cumC), cumD: cumD, manque: Math.max(0, Math.round(cumC - cumD)), taches: tk });
    }
    return { jours: jours, f: f, sansDuree: sansDuree };
  };
  C.alertesTemps = function () {
    if (!C.libre(C.today())) return [];
    var j = C.charge().jours.filter(function (x) { return x.manque > 0; })[0];
    return j ? ['Surcharge prévue d\'ici le ' + C.d(j.s).toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'numeric' }) + ' : il manque ' + C.duree(j.manque) + ' (voir l\'onglet Temps).'] : [];
  };

  /* Créneaux libres assez longs, avant l'échéance, en respectant « pas de tâche lourde après… » */
  C.creneaux = function (t, max) {
    var f = C.facteurTemps().f, besoin = Math.ceil((t.estim * f) / 15) * 15, lourde = t.estim >= 60;
    var limite = lourde ? C.hm(db().params.lourdApres) : null, auj = C.today(), out = [];
    var maint = new Date(), mn = Math.ceil((maint.getHours() * 60 + maint.getMinutes()) / 15) * 15;
    for (var i = 0; i < HORIZON && out.length < (max || 3); i++) {
      var s = C.addDays(auj, i);
      if (t.ech && s > t.ech) break;
      var lib = C.libre(s, i === 0 ? mn : null);
      if (!lib) return null;
      lib.libres.forEach(function (x) {
        var fin = limite != null ? Math.min(x[1], limite) : x[1];
        if (out.length < (max || 3) && fin - x[0] >= besoin) out.push({ s: s, debut: x[0], fin: x[0] + besoin });
      });
    }
    return { besoin: besoin, liste: out };
  };

  var st = { tache: '' };
  C.mods.temps = {
    render: function (el) {
      var p = db().params, ft = C.facteurTemps(), ok = !!C.libre(C.today());
      var h = '<h2>Temps</h2><p class="muted">Le Cabinet compare votre temps libre et vos tâches. Il propose des créneaux ; il ne déplace jamais rien tout seul.</p>';
      h += '<div class="grid"><div class="card"><h3>Vos disponibilités</h3>' +
        '<p><label for="tp-deb">Journée de</label> <input type="time" id="tp-deb" value="' + C.esc(p.dispoDebut) + '"> <label for="tp-fin">à</label> <input type="time" id="tp-fin" value="' + C.esc(p.dispoFin) + '"></p>' +
        '<p><label for="tp-blocs">Blocs protégés (repas, repos…)</label><br><input id="tp-blocs" style="width:100%" value="' + C.esc(p.blocs) + '"><br><small>Format : 12:00-13:00, 19:00-20:00</small></p>' +
        '<p><label for="tp-lourd">Pas de tâche lourde (1 h et plus) après</label> <input type="time" id="tp-lourd" value="' + C.esc(p.lourdApres) + '"></p></div>' +
        '<div class="card"><h3>Prévu contre réel</h3>' + (ft.fiable
          ? '<p class="big">' + (ft.f > 1 ? 'Vous sous-estimez de ' + Math.round((ft.f - 1) * 100) + ' %' : ft.f < 1 ? 'Vous surestimez de ' + Math.round((1 - ft.f) * 100) + ' %' : 'Estimations justes') + '</p><p>Calcul sur ' + ft.n + ' tâche(s) terminée(s). Les durées prévues sont corrigées de ce facteur (× ' + ft.f.toFixed(2).replace('.', ',') + ').</p>'
          : '<p>Pas encore assez de tâches terminées avec durée prévue et durée réelle (' + ft.n + ' sur 3 nécessaires). Les durées prévues sont utilisées telles quelles.</p>') +
        '<p class="muted"><small>Renseignez « durée réelle » en marquant une tâche « Fait » dans l\'Agenda.</small></p></div></div>';
      if (!ok) { el.innerHTML = h + '<p class="avert">Indiquez une journée valide (début avant la fin) pour calculer le temps disponible.</p>'; return; }
      var c = C.charge(), al = C.alertesTemps();
      if (al.length) h += '<ul class="alertes"><li>' + C.esc(al[0]) + '</li></ul>';
      h += '<h3>Les 7 prochains jours</h3><div class="tbl"><table><tr><th scope="col">Jour</th><th scope="col" class="num">Temps libre</th><th scope="col" class="num">Tâches dues</th><th scope="col" class="num">Cumul tâches</th><th scope="col" class="num">Cumul libre</th><th scope="col">État</th></tr>' +
        c.jours.map(function (j, i) {
          return '<tr><th scope="row">' + C.esc(C.d(j.s).toLocaleDateString('fr-BE', { weekday: 'short', day: 'numeric', month: 'numeric' })) + (i === 0 ? ' <small>(reste du jour)</small>' : '') +
            (j.sansFin ? ' <small>(' + j.sansFin + ' rdv sans fin : 1 h)</small>' : '') + '</th><td class="num">' + C.duree(j.dispo) + '</td><td class="num">' + C.duree(j.charge) +
            '</td><td class="num">' + C.duree(j.cumC) + '</td><td class="num">' + C.duree(j.cumD) + '</td><td>' +
            (j.manque ? '<span class="badge">surcharge : il manque ' + C.duree(j.manque) + '</span>' : '<span class="badge ok">ça passe</span>') + '</td></tr>';
        }).join('') + '</table></div>';
      if (c.sansDuree.length) h += '<p class="muted">Sans durée prévue, donc non comptées : ' + c.sansDuree.map(function (t) { return C.esc(t.titre); }).join(', ') + '.</p>';
      var ouvertes = db().tasks.filter(function (t) { return t.statut !== 'fait' && t.estim > 0 && !planifiee(t); });
      h += '<h3>Trouver un créneau</h3>';
      if (!ouvertes.length) h += '<p class="muted">Aucune tâche ouverte avec une durée prévue (et pas encore bloquée dans l\'agenda).</p>';
      else {
        if (!ouvertes.some(function (t) { return t.id === st.tache; })) st.tache = ouvertes[0].id;
        var t = ouvertes.find(function (x) { return x.id === st.tache; }), cr = C.creneaux(t, 3);
        h += '<p><label for="tp-tache">Tâche</label> <select id="tp-tache">' + ouvertes.map(function (x) {
          return '<option value="' + x.id + '"' + (x.id === st.tache ? ' selected' : '') + '>' + C.esc(x.titre + ' (' + C.duree(x.estim) + (x.ech ? ', avant le ' + C.dateCourt(x.ech) : '') + ')') + '</option>';
        }).join('') + '</select></p><p>Durée à prévoir : <strong>' + C.duree(cr.besoin) + '</strong>' + (ft.fiable ? ' (corrigée de votre facteur)' : '') + '.</p>';
        h += cr.liste.length ? '<ul>' + cr.liste.map(function (x, i) {
          return '<li>' + C.esc(C.dateLong(x.s)) + ', ' + C.hhmm(x.debut) + '–' + C.hhmm(x.fin) + ' <button type="button" class="b mini" data-bloque="' + i + '">Bloquer ce créneau</button></li>';
        }).join('') + '</ul>' : '<p class="avert">Aucun créneau assez long avant l\'échéance. Réduisez la tâche, déplacez un rendez-vous ou repoussez l\'échéance : à vous de choisir.</p>';
        st.liste = cr.liste; st.t = t;
      }
      el.innerHTML = h;
    }
  };
  var panel = document.getElementById('temps');
  panel.addEventListener('change', function (e) {
    var t = e.target, p = db().params, k = { 'tp-deb': 'dispoDebut', 'tp-fin': 'dispoFin', 'tp-blocs': 'blocs', 'tp-lourd': 'lourdApres' }[t.id];
    if (k) { p[k] = t.value.trim(); C.commit(); }
    else if (t.id === 'tp-tache') { st.tache = t.value; C.render(); }
  });
  panel.addEventListener('click', function (e) {
    var b = e.target.closest('[data-bloque]');
    if (!b) return;
    var x = st.liste[+b.getAttribute('data-bloque')], t = st.t;
    if (!confirm('Ajouter « ' + t.titre + ' » à l\'agenda le ' + C.dateLong(x.s) + ' de ' + C.hhmm(x.debut) + ' à ' + C.hhmm(x.fin) + ' ?')) return;
    db().events.push({ id: C.uid(), titre: 'Tâche : ' + t.titre, date: x.s, debut: C.hhmm(x.debut), fin: C.hhmm(x.fin), lieu: '', cat: 'Personnel', rappel: null, rec: 'non', recFin: '', note: '', tache: t.id });
    C.commit();
    C.toast('Créneau ajouté à l\'agenda.');
  });
})();
