/* =========================================================
   Antiquaires & brocantes — lieux permanents et événements ponctuels
   OpenStreetMap (Overpass) seulement sur demande, après confirmation, et noté au journal.
   ========================================================= */
(function () {
  var db = function () { return C.db; };
  var TYPES_LIEU = ['antiquaire', 'brocanteur', 'friperie', 'dépôt-vente', 'seconde main', 'magasin solidaire', 'salle de ventes', 'autre'];
  var TYPES_EVT = ['brocante', 'vide-grenier', 'marché aux puces', 'salon d\'antiquaires', 'vente aux enchères', 'autre'];
  // types cherchables sur OpenStreetMap ; friperie = magasin de vêtements marqué « seconde main » (shop=clothes + second_hand=yes/only)
  var OSM_TYPES = { antiques: 'antiquaire', friperie: 'friperie', second_hand: 'seconde main', charity: 'magasin solidaire' };
  var RAYONS = ['5', '10', '25', '50', '100', '150'];
  var st = { vue: 'lieux', rayon: '10', types: { antiques: true, friperie: true, second_hand: true, charity: true }, osm: null, osmErreur: '', osmEnCours: false };

  function ref() { return C.geoTexte(db().params.ville); }
  C.distanceLieu = function (o) { // vol d'oiseau depuis le lieu de référence ; coordonnées OSM si connues, sinon code postal / ville
    var r = ref(), pt = o.lat != null ? { lat: o.lat, lon: o.lon } : C.geo(o.cp, o.ville);
    return r && pt ? Math.round(C.km(r, pt)) : null;
  };
  var distTxt = function (o) { var k = C.distanceLieu(o); return k == null ? 'non renseignée' : '≈ ' + k + ' km à vol d’oiseau'; };
  C.aReconfirmer = function (e) { return !e.verifie || C.diffDays(e.verifie, C.today()) > 7; };
  C.evtPasse = function (e) { return (e.fin || e.debut) < C.today(); };
  function lien(url, txt) { return /^https?:\/\//.test(url || '') ? '<a href="' + C.esc(url) + '" target="_blank" rel="noopener noreferrer">' + C.esc(txt) + '</a>' : C.esc(txt); }

  /* ---------- Formulaires ---------- */
  function editLieu(o) {
    var neuf = !o;
    o = o || { type: 'antiquaire', source: 'saisie' };
    C.form({
      titre: neuf ? 'Nouveau lieu permanent' : 'Modifier le lieu',
      val: o,
      champs: [
        { k: 'nom', l: 'Nom', req: true }, { k: 'type', l: 'Type', t: 'select', o: TYPES_LIEU },
        { k: 'adresse', l: 'Adresse' }, { k: 'cp', l: 'Code postal' }, { k: 'ville', l: 'Ville' },
        { k: 'horaires', l: 'Horaires', aide: 'Recopiez-les de la vitrine ou du site, avec la date à laquelle vous les avez vus.' },
        { k: 'specialites', l: 'Spécialités' }, { k: 'tel', l: 'Téléphone' }, { k: 'site', l: 'Site web', t: 'url' },
        { k: 'visite', l: 'Dernière visite', t: 'date' }, { k: 'note', l: 'Note', t: 'textarea' }
      ],
      ok: function (v) {
        if (neuf) { v.id = C.uid(); v.source = 'saisie'; db().lieux.push(v); } else Object.assign(o, v);
        C.commit();
      },
      suppr: neuf ? null : function () { db().lieux = db().lieux.filter(function (x) { return x !== o; }); C.commit(); }
    });
  }
  function editSortie(e) {
    var neuf = !e;
    e = e || { type: 'brocante', verifie: C.today() };
    C.form({
      titre: neuf ? 'Nouvel événement' : 'Modifier l\'événement',
      val: e,
      champs: [
        { k: 'nom', l: 'Nom', req: true }, { k: 'type', l: 'Type', t: 'select', o: TYPES_EVT },
        { k: 'debut', l: 'Date (1er jour)', t: 'date', req: true }, { k: 'fin', l: 'Dernier jour (si plusieurs jours)', t: 'date' },
        { k: 'heures', l: 'Heures', aide: 'ex. 7:00 – 15:00' }, { k: 'lieu', l: 'Lieu exact (place, rue…)' },
        { k: 'cp', l: 'Code postal' }, { k: 'ville', l: 'Ville' },
        { k: 'exposants', l: 'Nombre d\'exposants annoncé', t: 'number' },
        { k: 'source', l: 'Source (lien de l\'annonce)', t: 'url' },
        { k: 'verifie', l: 'Infos vérifiées le', t: 'date', aide: 'Reconfirmez la veille : annulations fréquentes (météo, autorisations).' },
        { k: 'note', l: 'Note', t: 'textarea' }
      ],
      ok: function (v) {
        if (v.fin && v.fin < v.debut) { alert('Le dernier jour est avant le premier.'); return; }
        if (neuf) { v.id = C.uid(); db().sorties.push(v); } else Object.assign(e, v);
        C.commit();
      },
      suppr: neuf ? null : function () { db().sorties = db().sorties.filter(function (x) { return x !== e; }); C.commit(); }
    });
  }

  /* ---------- OpenStreetMap (Overpass), sur demande ---------- */
  C.requeteOverpass = function (lat, lon, km, types) { // types : ['antiques', 'friperie', 'second_hand', 'charity'] (tous par défaut)
    types = types || Object.keys(OSM_TYPES);
    var autour = '(around:' + Math.round(km * 1000) + ',' + lat.toFixed(4) + ',' + lon.toFixed(4) + ')', shops = types.filter(function (t) { return t !== 'friperie'; }), q = '';
    if (shops.length) q += 'nwr["shop"~"^(' + shops.join('|') + ')$"]' + autour + ';';
    if (types.indexOf('friperie') >= 0) q += 'nwr["shop"="clothes"]["second_hand"~"^(yes|only)$"]' + autour + ';';
    // 150 km : environ 1 500 lieux et une minute de calcul chez Overpass (mesuré le 02/11/2026)
    return '[out:json][timeout:' + (km > 50 ? 180 : 60) + '];(' + q + ');out center tags;';
  };
  C.lireOverpass = function (json) { // éléments OSM → lieux candidats (rien n'est complété ni deviné)
    return (json.elements || []).map(function (el) {
      var t = el.tags || {}, lat = el.lat != null ? el.lat : el.center && el.center.lat, lon = el.lon != null ? el.lon : el.center && el.center.lon;
      if (lat == null || !t.name) return null;
      return {
        osmId: el.type + '/' + el.id, nom: t.name, type: t.shop === 'clothes' ? 'friperie' : OSM_TYPES[t.shop] || 'autre', lat: lat, lon: lon,
        adresse: [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '), cp: t['addr:postcode'] || '', ville: t['addr:city'] || '',
        horaires: t.opening_hours || '', tel: t.phone || t['contact:phone'] || '', site: t.website || t['contact:website'] || '', specialites: '', source: 'OpenStreetMap'
      };
    }).filter(Boolean);
  };
  function chercherOSM() {
    var r = ref(), km = +st.rayon, types = Object.keys(OSM_TYPES).filter(function (t) { return st.types[t]; });
    if (!r) { alert('Indiquez d\'abord votre lieu de référence dans Paramètres.'); return; }
    if (!types.length) { alert('Cochez au moins un type de lieu.'); return; }
    if (!confirm('Le Cabinet va interroger OpenStreetMap (overpass-api.de) en envoyant les coordonnées de « ' + r.cp + ' ' + r.nom + ' » et un rayon de ' + km + ' km.\nAucune autre donnée n\'est envoyée.' +
      (km >= 100 ? '\n\nGrand rayon : la recherche peut prendre une à deux minutes et donner plus d\'un millier de lieux.' : '') + '\n\nContinuer ?')) return;
    db().journal.unshift({ quand: new Date().toISOString(), service: 'OpenStreetMap (Overpass)', donnees: 'coordonnées de ' + r.cp + ' ' + r.nom + ', rayon ' + km + ' km, ' + types.map(function (t) { return OSM_TYPES[t]; }).join(', ') });
    db().journal = db().journal.slice(0, 50);
    C.save();
    st.osmEnCours = true; st.osmErreur = ''; st.osm = null; C.render();
    fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(C.requeteOverpass(r.lat, r.lon, km, types))
    }).then(function (rep) {
      if (!rep.ok) throw new Error('réponse ' + rep.status + (rep.status === 429 ? ' (trop de demandes, réessayez dans une minute)' : ''));
      return rep.json();
    }).then(function (j) { // tri du plus proche au plus loin
      st.osm = C.lireOverpass(j).sort(function (a, b) { return C.distanceLieu(a) - C.distanceLieu(b); });
    })
      .catch(function (e) { st.osmErreur = 'Recherche impossible : ' + (e.message || e) + '. Vérifiez la connexion Internet.'; })
      .then(function () { st.osmEnCours = false; if (C.tab === 'lieux') C.render(); });
  }

  /* ---------- Vues ---------- */
  function vueLieux() {
    var l = db().lieux.slice().sort(function (a, b) { var x = C.distanceLieu(a), y = C.distanceLieu(b); return (x == null ? 1e9 : x) - (y == null ? 1e9 : y); });
    var h = '<div class="row"><span class="spacer"></span><button type="button" class="b" data-x="lieu">+ Lieu</button></div>';
    h += l.length ? '<div class="tbl"><table><tr><th scope="col">Nom</th><th scope="col">Type</th><th scope="col">Adresse</th><th scope="col" class="num">Distance</th><th scope="col">Horaires</th><th scope="col">Spécialités</th><th scope="col">Dernière visite</th><th scope="col">Actions</th></tr>' +
      l.map(function (o) {
        return '<tr><td>' + lien(o.site, o.nom) + (o.source === 'OpenStreetMap' ? ' <small>(OSM)</small>' : '') + '</td><td>' + C.esc(o.type) + '</td><td>' + C.esc([o.adresse, [o.cp, o.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ') || 'non renseignée') +
          '</td><td class="num">' + C.esc(distTxt(o)) + '</td><td>' + C.esc(o.horaires || 'non renseignés') + '</td><td>' + C.esc(o.specialites || '—') + '</td><td>' + C.dateCourt(o.visite) +
          '</td><td><button type="button" class="b mini" data-visite="' + o.id + '">Visité aujourd\'hui</button> <button type="button" class="b b2 mini" data-lieu="' + o.id + '">Fiche</button></td></tr>';
      }).join('') + '</table></div>' : '<p class="muted">Aucun lieu enregistré.</p>';
    var r = ref();
    h += '<div class="card"><h3>Chercher sur OpenStreetMap</h3><p>Antiquaires, friperies, magasins de seconde main et magasins solidaires autour de ' + (r ? '<strong>' + C.esc(r.cp + ' ' + r.nom) + '</strong>' : 'votre lieu de référence (à indiquer dans Paramètres)') + '.</p>' +
      '<p class="muted"><small>Service externe, seulement quand vous cliquez. Données © contributeurs OpenStreetMap (ODbL), souvent incomplètes : un magasin absent peut exister, des horaires peuvent être anciens.</small></p>' +
      '<fieldset><legend>Types de lieux</legend><div class="row">' + Object.keys(OSM_TYPES).map(function (t) {
        return '<label><input type="checkbox" data-type="' + t + '"' + (st.types[t] ? ' checked' : '') + '> ' + C.esc(OSM_TYPES[t]) + '</label>';
      }).join('') + '</div></fieldset>' +
      '<div class="row"><label for="li-rayon">Rayon</label> <select id="li-rayon">' + RAYONS.map(function (k) { return '<option value="' + k + '"' + (st.rayon === k ? ' selected' : '') + '>' + k + ' km</option>'; }).join('') + '</select>' +
      '<button type="button" class="b" data-x="osm"' + (st.osmEnCours ? ' disabled' : '') + '>' + (st.osmEnCours ? 'Recherche en cours…' : 'Chercher') + '</button></div>' +
      (st.osmEnCours && +st.rayon >= 100 ? '<p class="muted" role="status">Grand rayon : jusqu\'à deux minutes d\'attente.</p>' : '');
    if (st.osmErreur) h += '<p class="avert">' + C.esc(st.osmErreur) + '</p>';
    if (st.osm) {
      var connus = db().lieux.map(function (o) { return o.osmId; });
      if (!st.osm.length) h += '<p>Aucun résultat dans ce rayon sur OpenStreetMap.</p>';
      else {
        h += '<p>' + st.osm.length + ' résultat(s), du plus proche au plus loin :</p>';
        ['antiquaire', 'friperie', 'seconde main', 'magasin solidaire', 'autre'].forEach(function (ty) { // un tiroir par type
          var l = st.osm.map(function (o, i) { return [o, i]; }).filter(function (x) { return x[0].type === ty; });
          if (!l.length) return;
          h += '<details' + (l.length <= 30 ? ' open' : '') + '><summary>' + C.esc(ty.charAt(0).toUpperCase() + ty.slice(1)) + ' (' + l.length + ')</summary><ul>' + l.map(function (x) {
            var o = x[0];
            return '<li>' + C.esc(o.nom) + ' — ' + C.esc(distTxt(o)) + (o.ville || o.adresse ? ', ' + C.esc([o.adresse, o.ville].filter(Boolean).join(', ')) : '') + ' ' +
              (connus.indexOf(o.osmId) >= 0 ? '<span class="badge ok">déjà dans vos lieux</span>' : '<button type="button" class="b mini" data-osm="' + x[1] + '">Ajouter à mes lieux</button>') + '</li>';
          }).join('') + '</ul></details>';
        });
      }
    }
    return h + '</div>';
  }
  function vueSorties() {
    var avenir = db().sorties.filter(function (e) { return !C.evtPasse(e); }).sort(function (a, b) { return a.debut.localeCompare(b.debut); });
    var passes = db().sorties.filter(C.evtPasse).sort(function (a, b) { return b.debut.localeCompare(a.debut); });
    function ligne(e, actif) {
      return '<tr><td>' + C.dateCourt(e.debut) + (e.fin && e.fin !== e.debut ? ' → ' + C.dateCourt(e.fin) : '') + (e.heures ? '<br><small>' + C.esc(e.heures) + '</small>' : '') + '</td><td>' + lien(e.source, e.nom) + '</td><td>' + C.esc(e.type) +
        '</td><td>' + C.esc([e.lieu, [e.cp, e.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ') || 'non renseigné') + '</td><td class="num">' + C.esc(distTxt(e)) + '</td><td class="num">' + (e.exposants != null ? C.esc(e.exposants) : '—') +
        '</td><td>' + (e.verifie ? 'vérifié le ' + C.dateCourt(e.verifie) : 'non vérifié') + (actif && C.aReconfirmer(e) ? ' <span class="badge">à reconfirmer</span>' : '') + '</td><td>' +
        (actif ? '<button type="button" class="b mini" data-agenda="' + e.id + '">Ajouter à l\'agenda</button> ' : '') + '<button type="button" class="b b2 mini" data-sortie="' + e.id + '">Fiche</button></td></tr>';
    }
    var tete = '<tr><th scope="col">Date</th><th scope="col">Événement</th><th scope="col">Type</th><th scope="col">Lieu</th><th scope="col" class="num">Distance</th><th scope="col" class="num">Exposants</th><th scope="col">Vérification</th><th scope="col">Actions</th></tr>';
    var h = '<div class="row"><span class="spacer"></span><button type="button" class="b" data-x="sortie">+ Événement</button></div>' +
      '<p class="muted">Pas de source automatique fiable pour les brocantes : recopiez l\'annonce (affiche, site de la commune, agenda spécialisé) avec sa date de vérification. Reconfirmez la veille avant de vous déplacer.</p>';
    h += avenir.length ? '<div class="tbl"><table>' + tete + avenir.map(function (e) { return ligne(e, true); }).join('') + '</table></div>' : '<p class="muted">Aucun événement à venir.</p>';
    if (passes.length) h += '<details><summary>Archives (' + passes.length + ' événement(s) passé(s))</summary><div class="tbl"><table>' + tete + passes.map(function (e) { return ligne(e, false); }).join('') + '</table></div></details>';
    return h;
  }
  C.mods.lieux = {
    render: function (el) {
      el.innerHTML = '<h2>Antiquaires &amp; brocantes</h2><div class="row" role="group" aria-label="Rubrique">' +
        [['lieux', 'Lieux permanents (' + db().lieux.length + ')'], ['sorties', 'Événements ponctuels (' + db().sorties.filter(function (e) { return !C.evtPasse(e); }).length + ' à venir)']].map(function (v) {
          return '<button type="button" class="b b2" data-vue="' + v[0] + '" aria-pressed="' + (st.vue === v[0]) + '">' + v[1] + '</button>';
        }).join('') + '</div>' + (st.vue === 'lieux' ? vueLieux() : vueSorties());
    }
  };

  var panel = document.getElementById('lieux');
  var trouve = function (l, id) { return l.find(function (x) { return x.id === id; }); };
  panel.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    var a;
    if ((a = b.getAttribute('data-vue'))) { st.vue = a; C.render(); }
    else if ((a = b.getAttribute('data-lieu'))) editLieu(trouve(db().lieux, a));
    else if ((a = b.getAttribute('data-sortie'))) editSortie(trouve(db().sorties, a));
    else if ((a = b.getAttribute('data-visite'))) { trouve(db().lieux, a).visite = C.today(); C.commit(); }
    else if ((a = b.getAttribute('data-osm')) !== null) {
      var o = Object.assign({ id: C.uid() }, st.osm[+a]);
      db().lieux.push(o); C.commit(); C.toast('« ' + o.nom + ' » ajouté à vos lieux.');
    } else if ((a = b.getAttribute('data-agenda'))) {
      var s = trouve(db().sorties, a), heure = /(\d{1,2})[:h](\d{2})/.exec(s.heures || '');
      db().events.push({ id: C.uid(), titre: s.type.charAt(0).toUpperCase() + s.type.slice(1) + ' : ' + s.nom, date: s.debut, debut: heure ? ('0' + heure[1]).slice(-2) + ':' + heure[2] : '', fin: '',
        lieu: [s.lieu, s.ville].filter(Boolean).join(', '), cat: 'Personnel', rappel: heure ? 1440 : null, rec: s.fin && s.fin > s.debut ? 'jour' : 'non', recFin: s.fin && s.fin > s.debut ? s.fin : '', note: s.source || '' });
      C.commit(); C.toast('Ajouté à l\'agenda le ' + C.dateCourt(s.debut) + '.');
    } else if ((a = b.getAttribute('data-x'))) {
      if (a === 'lieu') editLieu(null); else if (a === 'sortie') editSortie(null); else if (a === 'osm') chercherOSM();
    }
  });
  panel.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'li-rayon') st.rayon = t.value;
    else if (t.getAttribute('data-type')) st.types[t.getAttribute('data-type')] = t.checked;
  });
})();
