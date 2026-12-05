/* =========================================================
   Tableau de bord, alertes (notifications PC, export .ics) et paramètres
   ========================================================= */
(function () {
  var db = function () { return C.db; };
  var lien = function (tab, txt) { return '<p><a href="#' + tab + '">' + txt + ' ›</a></p>'; };
  var li = function (l, vide) { return l.length ? '<ul>' + l.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>' : '<p class="muted">' + vide + '</p>'; };
  function evTxt(e, s) { return C.esc((e.debut ? e.debut + (e.fin ? '–' + e.fin : '') + ' · ' : '') + e.titre + (e.lieu ? ' (' + e.lieu + ')' : '')) + (s ? ' <small>' + C.esc(s) + '</small>' : ''); }

  /* ---------- Alertes calculées (bandeau du tableau de bord) ---------- */
  C.alertes = function () {
    var auj = C.today(), out = [];
    var retard = db().tasks.filter(function (t) { return t.statut !== 'fait' && t.ech && t.ech < auj; });
    if (retard.length) out.push(retard.length + ' tâche(s) en retard.');
    if (C.alertesTemps) out = out.concat(C.alertesTemps());
    db().factures.forEach(function (f) {
      if (f.payee) return;
      var j = C.diffDays(auj, f.ech);
      if (j < 0) out.push('Facture en retard : ' + f.lib + ' (' + C.fmt(f.montant) + ', échéance ' + C.dateCourt(f.ech) + ').');
      else if (j <= 3) out.push('Facture à payer ' + (j ? 'dans ' + j + ' jour(s)' : 'aujourd\'hui') + ' : ' + f.lib + ' (' + C.fmt(f.montant) + ').');
    });
    db().annonces.forEach(function (a) {
      var v = C.varPrix(a), h = a.hist || [];
      if (v != null && ['Acheté', 'Écarté', 'Disparu'].indexOf(a.statut) < 0 && C.diffDays(h[h.length - 1].d, auj) <= 7)
        out.push('Prix ' + (v < 0 ? 'en baisse' : 'en hausse') + ' (' + (v > 0 ? '+' : '') + v + ' %) : ' + a.titre + '.');
    });
    var n = db().events.length + db().mvts.length + db().annonces.length + db().tasks.length;
    if (n && (!db().lastBackup || C.diffDays(db().lastBackup.slice(0, 10), auj) > 7))
      out.push('Dernière sauvegarde : ' + (db().lastBackup ? 'il y a ' + C.diffDays(db().lastBackup.slice(0, 10), auj) + ' jours' : 'jamais') + '. Pensez à exporter vos données (Paramètres).');
    return out;
  };

  /* ---------- Tableau de bord ---------- */
  C.mods.accueil = {
    render: function (el) {
      var auj = C.today(), dem = C.addDays(auj, 1), j7 = C.addDays(auj, 7), al = C.alertes();
      var ia = C.dayItems(auj), id = C.dayItems(dem);
      var rdv = ia.ev.map(function (e) { return evTxt(e, 'aujourd\'hui'); }).concat(id.ev.map(function (e) { return evTxt(e, 'demain'); }));
      var tj = db().tasks.filter(function (t) { return t.statut !== 'fait' && t.ech && t.ech <= auj; })
        .map(function (t) { return C.esc(t.titre) + (t.ech < auj ? ' <span class="badge">en retard</span>' : ''); });
      var ech = db().tasks.filter(function (t) { return t.statut !== 'fait' && t.ech > auj && t.ech <= j7; })
        .map(function (t) { return { d: t.ech, x: 'Tâche : ' + C.esc(t.titre) }; })
        .concat(db().factures.filter(function (f) { return !f.payee && f.ech > auj && f.ech <= j7; })
          .map(function (f) { return { d: f.ech, x: 'Facture : ' + C.esc(f.lib) + ' — ' + C.esc(C.fmt(f.montant)) }; }))
        .sort(function (a, b) { return a.d.localeCompare(b.d); }).map(function (e) { return C.dateCourt(e.d) + ' — ' + e.x; });
      var t = C.totaux(auj.slice(0, 7)), p = db().params;
      var aPayer = db().factures.filter(function (f) { return !f.payee; });
      var dern = db().annonces.slice().sort(function (a, b) { return (b.vu || '').localeCompare(a.vu || '') || b.ajout.localeCompare(a.ajout); }).slice(0, 5)
        .map(function (a) { return C.esc(a.titre) + ' — ' + C.esc(C.fmt(C.prixActuel(a))) + ' <small>(vu le ' + C.dateCourt(a.vu) + ')</small>'; });
      var dt = C.d(auj);
      el.innerHTML = '<h2>Tableau de bord</h2>' +
        '<div class="card" style="margin-bottom:14px"><div class="big">' + C.esc(C.dateLong(auj).replace(/^./, function (c) { return c.toUpperCase(); })) + '</div><span class="muted">Semaine ' + C.isoWeek(dt) + '</span></div>' +
        (al.length ? '<h3>Alertes</h3><ul class="alertes">' + al.map(function (a) { return '<li>' + C.esc(a) + '</li>'; }).join('') + '</ul>' : '') +
        '<div class="grid">' +
        '<div class="card"><h3>Rendez-vous</h3>' + li(rdv, 'Aucun rendez-vous aujourd\'hui ni demain.') + lien('agenda', 'Agenda') + '</div>' +
        '<div class="card"><h3>Tâches du jour</h3>' + li(tj, 'Rien à faire aujourd\'hui.') + lien('agenda', 'Toutes les tâches') + '</div>' +
        '<div class="card"><h3>Échéances à 7 jours</h3>' + li(ech, 'Aucune échéance cette semaine.') + '</div>' +
        '<div class="card"><h3>Finances du mois</h3><p>Revenus : <strong>+ ' + C.fmt(t.rev) + '</strong><br>Dépenses : <strong>− ' + C.fmt(t.dep) + '</strong><br>' +
        'Solde déclaré : <strong>' + C.fmt(p.solde) + '</strong>' + (p.soldeDate ? ' <small>(au ' + C.dateCourt(p.soldeDate) + ')</small>' : '') + '</p>' + lien('finances', 'Finances') + '</div>' +
        '<div class="card"><h3>Factures à payer</h3><p class="big">' + C.fmt(aPayer.reduce(function (s, f) { return s + f.montant; }, 0)) + '</p><p>' + aPayer.length + ' facture(s) ouverte(s)</p>' + lien('finances', 'Factures') + '</div>' +
        '<div class="card"><h3>Dernières annonces</h3>' + li(dern, 'Aucune annonce enregistrée.') + lien('affaires', 'Bonnes affaires') + '</div>' +
        '</div>';
    }
  };

  /* ---------- Notifications sur ce PC (page ouverte) ---------- */
  function notifier(titre, corps) {
    if ('Notification' in window && Notification.permission === 'granted') {
      try { new Notification(titre, { body: corps }); return; } catch (e) { /* certains navigateurs refusent en file:// */ }
    }
    C.toast('🔔 ' + titre + ' — ' + corps, 15000);
  }
  function tic() {
    var now = new Date(), auj = C.today(), nb = db().notified, chg = false;
    [auj, C.addDays(auj, 1)].forEach(function (s) {
      db().events.forEach(function (e) {
        if (e.rappel == null || !C.occurs(e, s)) return;
        var deb = C.d(s), h = (e.debut || '09:00').split(':');
        deb.setHours(+h[0], +h[1], 0, 0);
        var k = 'e' + e.id + s;
        if (!nb[k] && now >= deb - e.rappel * 60000 && now < deb) {
          nb[k] = auj; chg = true;
          notifier('Rappel : ' + e.titre, C.dateLong(s) + (e.debut ? ' à ' + e.debut : '') + (e.lieu ? ' — ' + e.lieu : ''));
        }
      });
    });
    db().factures.forEach(function (f) {
      var k = 'f' + f.id + auj;
      if (!f.payee && !nb[k] && C.diffDays(auj, f.ech) <= 1) {
        nb[k] = auj; chg = true;
        notifier('Facture à payer : ' + f.lib, C.fmt(f.montant) + ' — échéance ' + C.dateCourt(f.ech));
      }
    });
    Object.keys(nb).forEach(function (k) { if (C.diffDays(nb[k], auj) > 3) { delete nb[k]; chg = true; } });
    if (chg) C.save();
  }
  (C.startHooks = C.startHooks || []).push(function () { tic(); setInterval(tic, 30000); });

  /* ---------- Export .ics (le téléphone alerte lui-même, même PC éteint) ---------- */
  function icsEsc(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  function fold(l) { // shortcut: coupe à 74 caractères, pas 75 octets ; les agendas courants l'acceptent
    var out = [];
    while (l.length > 74) { out.push(l.slice(0, 74)); l = ' ' + l.slice(74); }
    out.push(l);
    return out.join('\r\n');
  }
  C.ics = function () {
    var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Cabinet imperial//FR', 'CALSCALE:GREGORIAN'];
    var stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    var jour = function (s) { return s.replace(/-/g, ''); };
    function ev(uid, debut, fin, titre, lieu, desc, rrule, alarme) {
      L.push('BEGIN:VEVENT', 'UID:' + uid + '@cabinet-imperial', 'DTSTAMP:' + stamp, debut, fin);
      if (rrule) L.push(rrule);
      L.push('SUMMARY:' + icsEsc(titre));
      if (lieu) L.push('LOCATION:' + icsEsc(lieu));
      if (desc) L.push('DESCRIPTION:' + icsEsc(desc));
      if (alarme) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(titre), 'TRIGGER:' + alarme, 'END:VALARM');
      L.push('END:VEVENT');
    }
    db().events.forEach(function (e) {
      var d0 = jour(e.date), heure = !!e.debut, rr = null;
      var debut = heure ? 'DTSTART:' + d0 + 'T' + e.debut.replace(':', '') + '00' : 'DTSTART;VALUE=DATE:' + d0;
      var fin = heure ? 'DTEND:' + d0 + 'T' + (e.fin || e.debut).replace(':', '') + '00' : 'DTEND;VALUE=DATE:' + jour(C.addDays(e.date, 1));
      var freq = { jour: 'DAILY', semaine: 'WEEKLY', mois: 'MONTHLY', an: 'YEARLY' }[e.rec];
      if (freq) rr = 'RRULE:FREQ=' + freq + (e.recFin ? ';UNTIL=' + jour(e.recFin) + (heure ? 'T235959' : '') : '');
      ev(e.id, debut, fin, e.titre, e.lieu, e.note, rr, e.rappel == null ? null : '-PT' + e.rappel + 'M');
    });
    db().factures.filter(function (f) { return !f.payee; }).forEach(function (f) {
      ev(f.id, 'DTSTART;VALUE=DATE:' + jour(f.ech), 'DTEND;VALUE=DATE:' + jour(C.addDays(f.ech, 1)),
        'Facture : ' + f.lib + ' — ' + C.fmt(f.montant), '', f.note, null, '-PT15H'); // la veille à 9 h
    });
    db().tasks.filter(function (t) { return t.statut !== 'fait' && t.ech; }).forEach(function (t) {
      ev(t.id, 'DTSTART;VALUE=DATE:' + jour(t.ech), 'DTEND;VALUE=DATE:' + jour(C.addDays(t.ech, 1)), 'Tâche : ' + t.titre, '', t.note, null, 'PT9H'); // le jour même à 9 h
    });
    L.push('END:VCALENDAR');
    return L.map(fold).join('\r\n') + '\r\n';
  };

  /* ---------- Alertes vers le GSM : service local (cabinet-alertes.ps1) → ntfy ----------
     La page n'envoie rien sur Internet : elle remet la liste des rappels au service du PC (127.0.0.1),
     qui garde le canal ntfy et le jeton dans un fichier hors du site. */
  var SERVICE = 'http://127.0.0.1:8765';
  var gsm = { etat: null, verifie: false, minuterie: null };
  // Ouvert par double-clic (file://) : le service est contacté d'office. Version en ligne (filedn.eu) : seulement si le jeton
  // a été collé sur cet appareil — donc jamais sur l'iPhone (Safari bloquerait et signalerait l'appel).
  var SUR_PC = location.protocol === 'file:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var serviceUtile = function () { return SUR_PC || !!db().params.gsmJeton; };
  C.prochainesAlertes = function (jours) { // [{id, quand 'AAAA-MM-JJTHH:MM', texte}] — jamais de montant
    var auj = C.today(), detail = db().params.gsmDetail === 'titre', out = [];
    for (var i = 0; i <= (jours || 30); i++) {
      var s = C.addDays(auj, i);
      db().events.forEach(function (e) {
        if (e.rappel == null || !C.occurs(e, s)) return;
        var d = C.d(s), h = (e.debut || '09:00').split(':');
        d.setHours(+h[0], +h[1] - e.rappel, 0, 0);
        out.push({ id: 'e' + e.id + s, quand: C.ymd(d) + 'T' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2),
          texte: (detail ? 'Rappel : ' + e.titre : 'Rappel : rendez-vous') + (e.debut ? ' à ' + e.debut : '') + (s === C.ymd(d) ? '' : ' le ' + C.dateCourt(s)) });
      });
    }
    var fin = C.addDays(auj, jours || 30);
    db().factures.forEach(function (f) {
      if (f.payee || f.ech > fin) return;
      var veille = C.addDays(f.ech, -1);
      if (veille >= auj) out.push({ id: 'f' + f.id + '-veille', quand: veille + 'T09:00', texte: detail ? 'Facture à payer demain : ' + f.lib : 'Rappel : facture à payer demain' });
    });
    db().tasks.forEach(function (t) {
      if (t.statut === 'fait' || !t.ech || t.ech < auj || t.ech > fin) return;
      out.push({ id: 't' + t.id + t.ech, quand: t.ech + 'T09:00', texte: detail ? 'Tâche à faire aujourd\'hui : ' + t.titre : 'Rappel : tâche à faire aujourd\'hui' });
    });
    return out.sort(function (a, b) { return a.quand.localeCompare(b.quand); });
  };
  function appel(chemin, corps) { // délai court : le service est local
    var ctl = window.AbortController ? new AbortController() : null;
    if (ctl) setTimeout(function () { ctl.abort(); }, 2500);
    return fetch(SERVICE + chemin, corps ? { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(corps), signal: ctl && ctl.signal } : { signal: ctl && ctl.signal })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.erreur || 'erreur ' + r.status); return j; }); });
  }
  C.verifierService = function () {
    if (!serviceUtile()) { gsm.verifie = true; gsm.etat = null; return Promise.resolve(); }
    return appel('/etat').then(function (j) { gsm.etat = j; }, function () { gsm.etat = null; }).then(function () { gsm.verifie = true; if (C.tab === 'alertes') C.render(); });
  };
  C.synchroGsm = function (manuel) {
    var p = db().params;
    if (!p.gsmJeton) { if (manuel) alert('Collez d\'abord le jeton affiché par le service.'); return Promise.resolve(); }
    var l = C.prochainesAlertes(30);
    return appel('/alertes', { jeton: p.gsmJeton, alertes: l }).then(function (j) {
      gsm.etat = j;
      if (manuel) C.toast(l.length + ' rappel(s) remis au service local.');
    }, function (e) {
      if (manuel) alert('Le service local n\'a pas accepté la liste : ' + e.message + '\nVérifiez qu\'il est lancé et que le jeton est le bon.');
    }).then(function () { if (C.tab === 'alertes') C.render(); });
  };
  // après chaque enregistrement, la liste des rappels est remise au service (s'il est configuré), sans bloquer la page
  var saveOrig = C.save;
  C.save = function () {
    saveOrig();
    if (!db().params.gsmJeton) return;
    clearTimeout(gsm.minuterie);
    gsm.minuterie = setTimeout(function () { C.synchroGsm(false); }, 2000);
  };
  (C.startHooks = C.startHooks || []).push(function () { if (db().params.gsmJeton) C.synchroGsm(false); });
  function carteGsm() {
    var p = db().params, e = gsm.etat;
    var etat = !serviceUtile() ? 'non utilisé sur cet appareil (sur un téléphone, laissez le jeton vide)' : !gsm.verifie ? 'vérification…' : e ? '<span class="badge ok">actif</span> ' + (e.alertes != null ? e.alertes + ' rappel(s) en attente' : '') +
      (e.prochain ? ', prochain le ' + C.esc(e.prochain.replace('T', ' à ')) : '') + (e.erreur ? '<br><span class="badge">dernière erreur : ' + C.esc(e.erreur) + '</span>' : '') : '<span class="badge">absent</span> (non installé, arrêté, ou ce navigateur bloque l\'accès au PC)';
    return '<div class="card"><h3>Vers le GSM, même page fermée (ntfy)</h3>' +
      '<p>Service local sur ce PC : ' + etat + '</p>' +
      '<p><label for="gsm-jeton">Jeton du service</label><br><input id="gsm-jeton" autocomplete="off" spellcheck="false" style="width:100%" value="' + C.esc(p.gsmJeton) + '"><br><small>Affiché par le service à son installation. Il empêche une autre page web de vous envoyer de faux rappels.</small></p>' +
      '<p><label for="gsm-detail">Contenu des messages</label><br><select id="gsm-detail"><option value="neutre"' + (p.gsmDetail !== 'titre' ? ' selected' : '') + '>Neutre (« Rappel : rendez-vous à 15:00 »)</option>' +
      '<option value="titre"' + (p.gsmDetail === 'titre' ? ' selected' : '') + '>Avec le titre (« Rappel : Dentiste à 15:00 »)</option></select><br><small>Jamais de montant. Sur le serveur public ntfy.sh, le contenu transite par un tiers.</small></p>' +
      '<div class="row"><button type="button" class="b" data-x="gsm-sync">Envoyer la liste au service</button><button type="button" class="b b2" data-x="gsm-test">Message test réel vers le GSM</button>' +
      '<button type="button" class="b b2" data-x="gsm-etat">Vérifier</button></div>' +
      '<p class="muted"><small>Fonctionne tant que le PC est allumé. Seuls les rappels de <strong>cette</strong> version du Cabinet partent : sur le PC, la version ouverte par double-clic et la version en ligne (filedn.eu) ont chacune leurs propres données. Collez le jeton dans celle où vous saisissez vos rendez-vous.</small></p></div>';
  }

  C.mods.alertes = {
    render: function (el) {
      var perm = 'Notification' in window ? Notification.permission : 'indisponible';
      var permTxt = { granted: 'autorisées', denied: 'refusées (à changer dans les réglages du navigateur)', 'default': 'pas encore demandées', indisponible: 'non prises en charge par ce navigateur' }[perm];
      el.innerHTML = '<h2>Alertes</h2>' +
        '<div class="grid">' +
        '<div class="card"><h3>Sur cet appareil</h3><p>Notifications du navigateur : <strong>' + C.esc(permTxt) + '</strong>.</p>' +
        '<p class="muted">Elles ne fonctionnent que <strong>quand le Cabinet est ouvert</strong>. En cas de refus, un message s\'affiche dans la page.</p>' +
        '<div class="row"><button type="button" class="b" data-x="perm">Autoriser les notifications</button>' +
        '<button type="button" class="b b2" data-x="vrai">Notification réelle sur cet appareil</button></div></div>' +
        '<div class="card"><h3>Vers le GSM : export agenda (.ics)</h3><p>Exporte rendez-vous, factures ouvertes et tâches datées, avec leurs rappels. Importez le fichier dans Google Agenda ou l\'agenda Samsung : <strong>le téléphone alerte lui-même, même PC éteint</strong>.</p>' +
        '<p class="muted">Limite : pas de synchronisation, il faut réimporter après chaque modification (les doublons sont évités grâce aux identifiants).</p>' +
        '<div class="row"><button type="button" class="b" data-x="ics">Exporter l\'agenda (.ics)</button></div></div>' +
        '<div class="card"><h3>Tester une alerte</h3><p>Affiche un aperçu dans la page. <strong>Simulation : rien n\'est envoyé, nulle part.</strong></p>' +
        '<div class="row"><button type="button" class="b" data-x="simu">Tester une alerte (simulation)</button></div></div>' +
        carteGsm() + '</div>';
      if (!gsm.verifie && !gsm.encours) { gsm.encours = true; C.verifierService().then(function () { gsm.encours = false; }); }
    }
  };
  document.getElementById('alertes').addEventListener('click', function (e) {
    var b = e.target.closest('[data-x]');
    if (!b) return;
    var x = b.getAttribute('data-x');
    if (x === 'simu') C.toast('SIMULATION — rien n\'a été envoyé. Aperçu : 🔔 Rappel : Rendez-vous chez le dentiste, demain à 10:00.', 9000);
    else if (x === 'ics') C.download('cabinet-agenda.ics', C.ics(), 'text/calendar;charset=utf-8');
    else if (x === 'perm') {
      if (!('Notification' in window)) { alert('Ce navigateur ne gère pas les notifications.'); return; }
      Notification.requestPermission().then(function () { C.render(); }, function () { C.render(); });
    } else if (x === 'vrai') notifier('Cabinet impérial', 'Notification réelle de test, affichée sur cet appareil uniquement.');
    else if (x === 'gsm-sync') C.synchroGsm(true);
    else if (x === 'gsm-etat') { gsm.verifie = false; C.render(); }
    else if (x === 'gsm-test') {
      if (!db().params.gsmJeton) { alert('Collez d\'abord le jeton affiché par le service.'); return; }
      if (!confirm('Envoyer un vrai message de test vers votre GSM via ntfy ?')) return;
      appel('/test', { jeton: db().params.gsmJeton }).then(function () { C.toast('Message test envoyé : regardez votre GSM.'); }, function (e) { alert('Échec du test : ' + e.message); });
    }
  });
  document.getElementById('alertes').addEventListener('change', function (e) {
    var t = e.target, p = db().params;
    if (t.id === 'gsm-jeton') { p.gsmJeton = t.value.trim(); C.save(); C.synchroGsm(true); }
    else if (t.id === 'gsm-detail') { p.gsmDetail = t.value; C.save(); }
  });

  /* ---------- Paramètres ---------- */
  C.mods.parametres = {
    render: function (el) {
      var p = db().params, html = document.documentElement;
      var sel = function (id, l, v) { return '<select id="' + id + '">' + l.map(function (o) { return '<option value="' + o[0] + '"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>'; };
      el.innerHTML = '<h2>Paramètres &amp; sauvegardes</h2><div class="grid">' +
        '<div class="card"><h3>Apparence</h3>' +
        '<p><label for="p-theme">Thème</label><br>' + sel('p-theme', C.THEMES.map(function (t) { return [t, C.NOMS_THEMES[t]]; }), html.getAttribute('data-theme')) + '</p>' +
        '<p><label for="p-font">Police</label><br>' + sel('p-font', C.FONTS.map(function (f, i) { return [i, f]; }), html.getAttribute('data-font') || 0) + '</p>' +
        '<p><label for="p-reduce">Réduire les animations</label><br>' + sel('p-reduce', [['systeme', 'Comme Windows'], ['oui', 'Oui'], ['non', 'Non']], p.reduce) +
        '<br><small>Fige les motifs flottants et les transitions.</small></p></div>' +
        '<div class="card"><h3>Sauvegarde</h3><p>Dernière sauvegarde : <strong>' + (db().lastBackup ? C.esc(new Date(db().lastBackup).toLocaleString('fr-BE')) : 'jamais') + '</strong></p>' +
        '<p class="muted">Les données vivent dans le navigateur : un nettoyage des données de navigation les efface. Exportez régulièrement.</p>' +
        '<div class="row"><button type="button" class="b" data-x="exp">Exporter (JSON)</button>' +
        '<button type="button" class="b b2" data-x="imp">Restaurer…</button><input type="file" id="p-imp" accept=".json,application/json" class="sr" tabindex="-1" aria-hidden="true"></div></div>' +
        '<div class="card"><h3>Lieu de référence</h3><p><label for="p-ville">Ville ou code postal</label><br><input id="p-ville" value="' + C.esc(p.ville) + '"></p>' +
        '<p>' + (function () { var g = C.geoTexte(p.ville); return !p.ville ? '<span class="muted">Non renseigné : les distances ne peuvent pas être calculées.</span>' : g ? 'Repéré : <strong>' + C.esc(g.cp + ' ' + g.nom) + '</strong>' : '<span class="badge">introuvable dans la table belge</span>'; })() + '</p>' +
        '<p class="muted"><small>Distances calculées à vol d’oiseau, hors ligne, avec la table des codes postaux de <a href="https://www.geonames.org" target="_blank" rel="noopener">GeoNames</a> (licence CC-BY 4.0). La distance par la route est plus longue.</small></p></div>' +
        '<div class="card"><h3>Catégories financières</h3><p><label for="p-dep">Dépenses (séparées par des virgules)</label><br><textarea id="p-dep" rows="3" style="width:100%">' + C.esc(p.catsDep) + '</textarea></p>' +
        '<p><label for="p-rev">Revenus</label><br><textarea id="p-rev" rows="2" style="width:100%">' + C.esc(p.catsRev) + '</textarea></p></div>' +
        '<div class="card"><h3>Services externes</h3><ul>' +
        '<li><strong>filedn.eu</strong> : feuilles de style, icône et menus communs de vos sites. Chargés à l\'ouverture ; hors ligne, ils échouent sans gêner le Cabinet. Aucune donnée personnelle envoyée.</li>' +
        '<li><strong>OpenStreetMap (Overpass)</strong> : seulement quand vous cliquez « Chercher » (Antiquaires &amp; brocantes), après confirmation. Envoie les coordonnées de votre lieu de référence et le rayon.</li>' +
        '<li><strong>Service local d\'alertes</strong> (sur ce PC, 127.0.0.1) : seulement s\'il est installé (onglet Alertes). Il relaie vers ntfy.</li>' +
        '<li>Les liens d\'annonces s\'ouvrent seulement quand vous cliquez.</li></ul>' +
        '<h3>Journal des appels</h3>' + (db().journal.length ? '<ul>' + db().journal.slice(0, 8).map(function (j) {
          return '<li>' + C.esc(new Date(j.quand).toLocaleString('fr-BE')) + ' — ' + C.esc(j.service) + ' : ' + C.esc(j.donnees) + '</li>';
        }).join('') + '</ul>' : '<p class="muted">Aucun appel externe effectué par le Cabinet.</p>') + '</div>' +
        '<div class="card"><h3>Zone dangereuse</h3><p>Effacer toutes les données du Cabinet dans ce navigateur.</p><div class="row"><button type="button" class="b" data-x="raz">Tout effacer…</button></div></div>' +
        '</div>';
    }
  };
  var pp = document.getElementById('parametres');
  pp.addEventListener('change', function (e) {
    var t = e.target, p = db().params;
    if (t.id === 'p-theme') C.setTheme(t.value);
    else if (t.id === 'p-font') C.setFont(t.value);
    else if (t.id === 'p-reduce') { p.reduce = t.value; p.reduceChoisi = true; C.applyCalme(); }
    else if (t.id === 'p-ville') { p.ville = t.value.trim(); C.commit(); C.toast('Enregistré.', 2500); return; }
    else if (t.id === 'p-dep') p.catsDep = C.list(t.value).join(', ');
    else if (t.id === 'p-rev') p.catsRev = C.list(t.value).join(', ');
    else if (t.id === 'p-imp' && t.files[0]) { C.importJSON(t.files[0]); t.value = ''; return; }
    else return;
    C.save();
    C.toast('Enregistré.', 2500);
  });
  pp.addEventListener('click', function (e) {
    var b = e.target.closest('[data-x]');
    if (!b) return;
    var x = b.getAttribute('data-x');
    if (x === 'exp') C.exportJSON();
    else if (x === 'imp') C.$('#p-imp').click();
    else if (x === 'raz') {
      if (!confirm('Effacer TOUTES les données du Cabinet (agenda, finances, annonces) ?\nFaites d\'abord une sauvegarde si vous voulez pouvoir revenir en arrière.')) return;
      if (prompt('Pour confirmer, tapez EFFACER') !== 'EFFACER') { C.toast('Rien n\'a été effacé.'); return; }
      C.db = C.fresh(); C.save(); C.applyCalme(); C.render();
      C.toast('Données effacées.');
    }
  });
})();
