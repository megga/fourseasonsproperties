// La dictée en direct dans l'espace Notes (étape 6, toile « Notes, la dictée », décisions 46 à 53 de Julien, 14.12.2026).
// Ce fichier tient le moteur, sans écran : le micro, les sessions de transcription, le texte qui arrive, sa remise au
// propre par morceaux. L'écran (app/notes.js) le branche sur l'éditeur de la note.
//
// Le chemin : le micro s'ouvre (le navigateur demande l'accord) pendant que la gestion demande une session
// (POST /api/gestion/dictee → {jeton, adresse, mots, duree}, gestion/dictee.mjs) ; les deux obtenus, le WebSocket de
// l'adresse s'ouvre. Dès que le micro capte (`capte`), Greg peut parler, et même arrêter : rien ne se perd.
// L'audio part en PCM 16 kHz par paquets de 100 ms ; ce qui est dit avant l'ouverture attend dans un tampon.
// Le service rend un texte provisoire (partial_transcript), puis le fige à chaque pause (committed_transcript).
//
// Aucune limite de durée (décision 52). Une session dure au plus `duree` secondes : 30 s avant sa fin (4:30 pour 300 s),
// et jamais avant sa moitié (une session de 20 s est relayée à 10 s), le moteur demande un nouveau jeton, ouvre une
// seconde session, y passe l'audio dès qu'elle est prête, puis demande à l'ancienne de figer ce qu'elle a entendu avant
// de la fermer. Le texte des deux sessions reste dans l'ordre ; le
// minuteur continue. Si le jeton manque, il réessaie toutes les 2 s tant que l'ancienne session vit.
//
// La remise au propre (POST /api/gestion/dictee/propre) se fait par morceaux pendant la dictée : dès que le texte figé
// atteint 4 000 caractères, il part au moment d'une pause (un texte figé finit toujours à une pause). Les morceaux
// partent l'un après l'autre. À l'arrêt, le reste part à son tour (coupé sous 9 000 caractères s'il le faut), et un
// morceau qui avait échoué est retenté une fois. Si un morceau échoue encore, le moteur attend le choix de Greg :
// réessayer, garder tel quel, supprimer. Le choix vaut pour ce que l'écran montre en gris : tout ce qui suit le premier
// morceau en échec (les morceaux d'avant restent propres).
//
// Le moteur ne garde rien et n'enregistre rien : il dit à l'écran ce qui est propre (texteNet), ce qui ne l'est pas
// encore (texteGris) et ce qui est provisoire (provisoire). Les dépendances (le micro, le WebSocket, les appels, le
// temps) lui sont données : les essais (tests/gestion-dictee-moteur.test.mjs) les simulent.

(() => {
  // Les textes visibles de la dictée, provisoires (toile « Notes, la dictée ») : Julien les écrit.
  const TEXTES = {
    dicter: "Dicter",
    arreter: "Arrêter la dictée",
    bloque: "Micro bloqué",
    miseAuPropre: "Mise au propre",
    nonEnregistree: "Non enregistrée",
    reessayer: "Réessayer",
    garder: "Garder tel quel",
    supprimer: "Supprimer",
    pose: "Texte remis au propre",
    annuler: "Annuler",
    reprendre: "Reprendre",
    refuseBureau: "Le micro est bloqué. Autorisez-le dans le navigateur.",
    refuseIphone: "Le micro est bloqué. Autorisez-le dans Réglages, Safari.",
    coupee: "Connexion coupée. Le texte dicté est gardé.",
    arrierePlan: "Dictée arrêtée en quittant la gestion. Le texte est gardé.",
    trop: "Trop de dictées en peu de temps. Réessayez dans un instant.",
    panne: "La dictée ne répond pas. Réessayez dans un instant.",
  };

  const TAILLE = 4000; // un morceau remis au propre pendant la dictée (décision 52)
  const MAX_APPEL = 9000; // sous les 10 000 caractères de /dictee/propre
  const MAX_OCTETS = 15000; // et sous 15 000 octets UTF-8 par appel
  const AVANCE = 30; // le relais part 30 s avant la fin d'une session
  const ATTENTE_MICRO = 15000; // le micro (accord compris) et le réveil du son : 15 s au plus par étape (Safari reste parfois muet)
  const ATTENTE_OUVERTURE = 10000; // une session qui ne démarre pas en 10 s : le service ne répond pas
  const ATTENTE_FIN = 3000; // le texte figé demandé à l'arrêt, attendu 3 s au plus
  const GRACE = 400; // après un texte figé, un provisoire qui suit encore
  const TAUX = 16000;
  const TAMPON = 600; // 60 s d'audio en attente d'une session, au plus
  // Les messages d'erreur du service : la session est perdue. « commit_throttled » ne l'est pas.
  const ERREURS = new Set(["error", "auth_error", "quota_exceeded", "unaccepted_terms", "rate_limited", "queue_overflow", "resource_exhausted",
    "session_time_limit_exceeded", "input_error", "invalid_request", "chunk_size_exceeded", "insufficient_audio_activity", "transcriber_error"]);

  const joindre = (parts) => parts.map((p) => String(p || "").trim()).filter(Boolean).join(" ");
  // La plus longue tête de t sous max caractères et maxOctets octets UTF-8, sans couper une lettre en deux.
  function borne(t, max, maxOctets) {
    let i = 0, o = 0;
    while (i < t.length && i < max) {
      const c = t.codePointAt(i), n = c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4, l = c > 0xffff ? 2 : 1;
      if (o + n > maxOctets || i + l > max) break;
      o += n; i += l;
    }
    return i;
  }
  // Un texte trop long pour un appel (caractères ou octets), coupé à une fin de phrase, sinon à un blanc.
  function couperLong(texte, max = MAX_APPEL, maxOctets = MAX_OCTETS) {
    const sortie = [];
    let t = texte.trim();
    for (;;) {
      const lim = borne(t, max, maxOctets);
      if (lim >= t.length) break;
      const bout = t.slice(0, lim);
      let k = Math.max(bout.lastIndexOf(". "), bout.lastIndexOf("? "), bout.lastIndexOf("! "));
      k = k > lim / 2 ? k + 1 : bout.lastIndexOf(" ");
      if (k <= 0) k = lim;
      sortie.push(t.slice(0, k).trim());
      t = t.slice(k).trim();
    }
    if (t) sortie.push(t);
    return sortie;
  }
  // Le temps écoulé, m:ss (h:mm:ss au-delà d'une heure).
  function minuteur(ms) {
    const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
  }
  // Des Int16 en base64, par tranches (String.fromCharCode n'aime pas les très longues listes).
  function base64(pcm) {
    const o = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
    let s = "";
    for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode.apply(null, o.subarray(i, i + 0x8000));
    return btoa(s);
  }
  const SILENCE = new Int16Array(TAUX / 10);
  // Le niveau de la voix dans un paquet, en n tranches de 0 (-55 dB et moins) à 1 (-15 dB et plus).
  function niveaux(pcm, n = 9) {
    const pas = Math.floor(pcm.length / n);
    return Array.from({ length: n }, (_, k) => {
      let s = 0;
      for (let i = k * pas; i < (k + 1) * pas; i++) s += pcm[i] * pcm[i];
      return Math.max(0, Math.min(1, (20 * Math.log10(Math.sqrt(s / pas) / 32768 || 1e-9) + 55) / 40));
    });
  }

  const horlogeNavigateur = {
    maintenant: () => Date.now(),
    attendre: (f, ms) => setTimeout(f, ms),
    annuler: (t) => clearTimeout(t),
  };

  /**
   * Le moteur d'une dictée. o : { ouvrir() → Promise<{jeton, adresse, mots, duree}> (une erreur porte .statut),
   * propre(texte) → Promise<texte> (facultatif : sans lui, le texte est posé tel que dicté), surNiveau([9 niveaux de 0 à 1])
   * à chaque paquet du micro, WebSocket, capteur(surAudio) → Promise<{arreter()}> (surAudio reçoit des Int16 à
   * 16 kHz), horloge, surChange(moteur), surMorceau(moteur), taille, avance }.
   * États : repos, ouverture, ecoute, propre (mise au propre), echec (en attente du choix), pose (texte posé).
   */
  function creer(o) {
    const h = o.horloge || horlogeNavigateur;
    const taille = o.taille || TAILLE, avance = o.avance ?? AVANCE;
    let etat = "repos", raison = "", erreur = "", debut = null, finLe = null, relais = 0;
    let pistes = [], courante = null, morceaux = [], capteur = null, attente = [], minuteurRelais = null, nettoyage = null, generation = 0, finDemandee = "";
    const signaler = () => { if (o.surChange) o.surChange(moteur); };

    function arreterCapteur() {
      const c = capteur; capteur = null;
      if (c) { try { c.arreter(); } catch {} }
    }
    function envoyerWs(p, m) {
      try { if (p.ws.readyState === undefined || p.ws.readyState === 1) p.ws.send(JSON.stringify(m)); } catch {}
    }
    const paquet = (pcm, commit) => ({ message_type: "input_audio_chunk", audio_base_64: base64(pcm), commit: !!commit, sample_rate: TAUX });
    function fermerWs(p) {
      p.retiree = true;
      try { p.ws.close(); } catch {}
    }
    function viderAttente() {
      const a = attente; attente = [];
      for (const pcm of a) envoyerWs(courante, paquet(pcm));
    }
    function audio(g, pcm) {
      if (g !== generation || (etat !== "ouverture" && etat !== "ecoute")) return;
      if (o.surNiveau) o.surNiveau(niveaux(pcm));
      if (courante && courante.prete && !courante.retiree) envoyerWs(courante, paquet(pcm));
      else { attente.push(pcm); if (attente.length > TAMPON) attente.shift(); }
    }

    // Une session : prête à son message session_started ; refusée si elle se ferme, signale une erreur ou se tait 10 s.
    function ouvrirPiste(g, s) {
      return new Promise((ok, ko) => {
        let ws;
        try { ws = new o.WebSocket(s.adresse); } catch (e) { ko(e); return; }
        const p = { ws, partiel: "", fige: [], prete: false, fermee: false, retiree: false, duree: s.duree, surFige: null, surPartiel: null };
        pistes.push(p);
        const delai = h.attendre(() => { if (!p.prete) { fermerWs(p); ko(new Error("délai")); } }, ATTENTE_OUVERTURE);
        ws.onmessage = (ev) => {
          let m;
          try { m = JSON.parse(ev.data); } catch { return; }
          if (g !== generation || !m) return;
          const type = m.message_type;
          if (type === "session_started") {
            if (p.prete) return;
            p.prete = true; h.annuler(delai);
            if (Array.isArray(s.mots) && s.mots.length) envoyerWs(p, { message_type: "update_keyterms", keyterms: s.mots });
            ok(p);
          } else if (type === "partial_transcript") {
            p.partiel = String(m.text || "");
            if (p.surPartiel) p.surPartiel();
            signaler();
          } else if (type === "committed_transcript") {
            fige(p, m.text);
          } else if (ERREURS.has(type)) {
            if (!p.prete) { h.annuler(delai); fermerWs(p); ko(new Error(type)); } else perdue(g, p);
          }
        };
        ws.onclose = () => {
          p.fermee = true;
          // Une session fermée avant d'être prête (un relais raté) est retirée : elle ne retient plus la découpe.
          if (!p.prete) { p.retiree = true; h.annuler(delai); ko(new Error("fermée")); return; }
          perdue(g, p);
        };
        ws.onerror = () => {};
      });
    }
    function fige(p, texte) {
      const t = String(texte || "").trim();
      p.partiel = "";
      if (t) p.fige.push(t);
      if (p.surFige) p.surFige();
      else if (p === courante && etat === "ecoute") couperMorceau(false);
      signaler();
    }
    // Une session perdue en route : la session courante, c'est une coupure ; une ancienne, rien.
    function perdue(g, p) {
      if (g !== generation || p.retiree) return;
      p.retiree = true;
      if (p === courante && etat === "ecoute") finir("coupee");
    }
    // La fin d'une session : elle fige ce qu'elle a entendu (un paquet de silence avec commit), puis se ferme. Ce qui
    // reste provisoire au bout de l'attente est gardé tel quel : rien ne se perd. Une session ne se termine qu'une fois,
    // même si l'arrêt tombe pendant un relais.
    function terminerPiste(p) {
      if (p.fin) return p.fin;
      return (p.fin = new Promise((ok) => {
        let grace = null, limite = null;
        const fin = () => {
          h.annuler(grace); h.annuler(limite);
          p.surFige = p.surPartiel = null;
          if (p.partiel.trim()) p.fige.push(p.partiel.trim());
          p.partiel = "";
          fermerWs(p);
          ok();
        };
        if (p.fermee || !p.prete || p.retiree) { fin(); return; }
        p.surFige = () => { h.annuler(grace); grace = h.attendre(() => { if (!p.partiel) fin(); }, GRACE); };
        p.surPartiel = () => h.annuler(grace);
        envoyerWs(p, paquet(SILENCE, true));
        // Arrêtée avant l'ouverture, la session a encore tout à transcrire : elle a le délai entier.
        limite = h.attendre(fin, p.partiel || p.rattrape ? ATTENTE_FIN : ATTENTE_FIN / 2);
      }));
    }

    // Le texte figé part en morceau : pendant la dictée, à 4 000 caractères, quand aucune ancienne session n'est encore
    // ouverte (l'ordre du texte) ; à la fin, tout.
    function couperMorceau(tout) {
      if (!tout && pistes.some((p) => p !== courante && !p.retiree)) return;
      const texte = joindre(pistes.flatMap((p) => p.fige));
      if (!texte || (!tout && texte.length < taille)) return;
      pistes.forEach((p) => { p.fige = []; });
      pistes = pistes.filter((p) => p === courante && !p.retiree);
      for (const t of couperLong(texte)) morceaux.push({ brut: t, propre: null, echec: false, enCours: false });
      nettoyer();
    }
    // Les morceaux remis au propre l'un après l'autre.
    function nettoyer() {
      if (nettoyage) return nettoyage;
      const g = generation;
      nettoyage = (async () => {
        for (;;) {
          const m = morceaux.find((x) => x.propre == null && !x.echec);
          if (!m || g !== generation) break;
          m.enCours = true;
          try {
            const r = String((o.propre ? await o.propre(m.brut) : m.brut) || "").trim();
            if (g !== generation) return;
            if (r) m.propre = r; else m.echec = true;
          } catch {
            if (g !== generation) return;
            m.echec = true;
          }
          m.enCours = false;
          if (m.propre != null && o.surMorceau) o.surMorceau(moteur);
          signaler();
        }
      })().finally(() => { nettoyage = null; });
      return nettoyage;
    }

    // Le relais part `avance` secondes avant la fin, jamais avant la moitié de la session : une session courte (30 s ou
    // moins) est relayée à sa moitié, pas à chaque seconde.
    function planifierRelais(g, p) {
      h.annuler(minuteurRelais);
      const duree = p.duree || 300;
      minuteurRelais = h.attendre(() => relayer(g), Math.max(duree - avance, duree / 2) * 1000);
    }
    async function relayer(g) {
      if (g !== generation || etat !== "ecoute") return;
      const ancienne = courante;
      try {
        const s = await o.ouvrir();
        if (g !== generation || etat !== "ecoute") return;
        const p = await ouvrirPiste(g, s);
        if (g !== generation || etat !== "ecoute") { fermerWs(p); return; }
        courante = p; relais++;
        viderAttente();
        planifierRelais(g, p);
        signaler();
        await terminerPiste(ancienne);
        if (g === generation && etat === "ecoute") couperMorceau(false);
        signaler();
      } catch {
        if (g === generation && etat === "ecoute" && courante === ancienne && !ancienne.retiree) minuteurRelais = h.attendre(() => relayer(g), 2000);
      }
    }

    function remettreAZero() {
      h.annuler(minuteurRelais); minuteurRelais = null;
      arreterCapteur();
      finDemandee = "";
      pistes.forEach(fermerWs);
      pistes = []; courante = null; attente = [];
    }
    function echouerOuverture(e) {
      remettreAZero();
      erreur = e && (e.name === "NotAllowedError" || e.name === "SecurityError") ? "refuse" : e && e.statut === 429 ? "trop" : "panne";
      etat = "repos";
      signaler();
    }

    function demarrer() {
      if (etat === "ouverture" || etat === "ecoute" || etat === "propre" || etat === "echec") return false;
      const g = ++generation;
      remettreAZero();
      etat = "ouverture"; raison = ""; erreur = ""; morceaux = []; debut = null; finLe = null; relais = 0;
      signaler();
      let cap, session;
      try { cap = Promise.resolve(o.capteur((pcm) => audio(g, pcm), () => microPerdu(g))); } catch (e) { cap = Promise.reject(e); }
      // La session se demande sans attendre le micro. Un micro refusé passe avant une session en panne : c'est lui qu'on dit.
      try { session = Promise.resolve(o.ouvrir()); } catch (e) { session = Promise.reject(e); }
      session.catch(() => {});
      cap.then(async (c) => {
        if (g !== generation || etat !== "ouverture") { try { c.arreter(); } catch {} return; }
        capteur = c;
        signaler();
        const s = await session;
        if (g !== generation || etat !== "ouverture") return;
        const p = await ouvrirPiste(g, s);
        if (g !== generation || etat !== "ouverture") { fermerWs(p); return; }
        courante = p; etat = "ecoute"; debut = h.maintenant();
        viderAttente();
        if (finDemandee) { p.rattrape = true; finir(finDemandee); return; }
        planifierRelais(g, p);
        signaler();
      }).catch((e) => { if (g === generation && etat === "ouverture") echouerOuverture(e); });
      return true;
    }

    // Le micro qui s'arrête de lui-même (la piste finie : un autre appareil, un appel) : comme une coupure.
    function microPerdu(g) {
      if (g !== generation) return;
      if (etat === "ecoute") finir("coupee");
      else if (etat === "ouverture") echouerOuverture(new Error("micro"));
    }
    // La fin de l'écoute : par Greg (stop), une coupure (coupee), la page quittée sur l'iPhone (arriere-plan), la note
    // fermée (fermee).
    async function finir(r) {
      // Arrêtée alors que le micro capte déjà : ce qui est dit attend la session, puis la dictée se termine.
      if (etat === "ouverture" && r === "stop" && (finDemandee || (capteur && attente.length))) {
        if (!finDemandee) { finDemandee = r; arreterCapteur(); signaler(); }
        return;
      }
      if (etat === "ouverture") { generation++; remettreAZero(); etat = "repos"; signaler(); return; }
      if (etat !== "ecoute") return;
      const g = generation;
      etat = "propre"; raison = r; finLe = h.maintenant();
      h.annuler(minuteurRelais); minuteurRelais = null;
      arreterCapteur();
      if (courante && attente.length) viderAttente();
      signaler();
      await Promise.all(pistes.filter((p) => !p.retiree || p.partiel).map(terminerPiste));
      if (g !== generation) return;
      courante = null;
      // Un morceau qui avait échoué pendant la dictée est retenté une fois.
      morceaux.forEach((m) => { m.echec = false; });
      couperMorceau(true);
      pistes = [];
      signaler();
      await nettoyer();
      if (g !== generation) return;
      conclure();
    }
    function conclure() {
      etat = !morceaux.length ? "repos" : morceaux.some((m) => m.propre == null) ? "echec" : "pose";
      signaler();
    }
    async function reessayer() {
      if (etat !== "echec") return;
      const g = generation;
      morceaux.forEach((m) => { m.echec = false; });
      etat = "propre"; signaler();
      await nettoyer();
      if (g === generation) conclure();
    }
    // Le choix porte sur le texte gris, tout ce qui suit le premier morceau en échec : « Garder tel quel » le pose tel
    // que dicté (jamais une version propre que Greg n'a pas vue), « Supprimer » le retire en entier (sans trou).
    function garder() {
      if (etat !== "echec") return;
      const k = prefixe();
      morceaux.forEach((m, i) => { if (i >= k) m.propre = m.brut; });
      raison = "garde"; etat = "pose"; signaler();
    }
    function supprimer() {
      if (etat !== "echec") return;
      morceaux = morceaux.slice(0, prefixe());
      raison = "supprime"; etat = morceaux.length ? "pose" : "repos"; signaler();
    }
    // Retour au repos après le texte posé (l'écran l'a repris), ou abandon de tout.
    function oublier() {
      generation++;
      remettreAZero();
      morceaux = []; etat = "repos"; raison = ""; erreur = "";
    }

    const prefixe = () => { const k = morceaux.findIndex((m) => m.propre == null); return k < 0 ? morceaux.length : k; };
    const moteur = {
      demarrer,
      arreter: () => finir("stop"),
      couper: (r) => finir(r || "coupee"),
      reessayer, garder, supprimer, oublier,
      get etat() { return etat; },
      get raison() { return raison; },
      get erreur() { return erreur; },
      get relais() { return relais; },
      // Le micro capte : ce qui est dit est gardé, que la session soit ouverte ou pas encore.
      get capte() { return !!capteur && (etat === "ouverture" || etat === "ecoute"); },
      // Le micro s'ouvre encore (l'accord du navigateur compris) : ce qui est dit n'est pas entendu.
      get ouvre() { return etat === "ouverture" && !capteur && !finDemandee; },
      get occupe() { return etat === "ouverture" || etat === "ecoute" || etat === "propre" || etat === "echec"; },
      ecoule: () => (debut == null ? 0 : (finLe ?? h.maintenant()) - debut),
      minuteur: () => minuteur(debut == null ? 0 : (finLe ?? h.maintenant()) - debut),
      // Ce qui est propre (la suite des morceaux remis au propre), ce qui ne l'est pas encore, ce qui est provisoire.
      texteNet: () => joindre(morceaux.slice(0, prefixe()).map((m) => m.propre)),
      texteGris: () => joindre([...morceaux.slice(prefixe()).map((m) => m.brut), ...pistes.flatMap((p) => p.fige)]),
      provisoire: () => joindre(pistes.map((p) => p.partiel)),
      // Le texte posé, et le texte dicté tel quel (pour « Annuler »).
      texteFinal: () => joindre(morceaux.map((m) => m.propre ?? m.brut)),
      texteBrut: () => joindre([...morceaux.map((m) => m.brut), ...pistes.flatMap((p) => p.fige), ...pistes.map((p) => p.partiel)]),
      morceaux: () => morceaux.map((m) => ({ ...m })),
    };
    return moteur;
  }

  /* Le micro du navigateur : PCM 16 bits, 16 kHz, mono, par paquets de 100 ms (app/dictee-capteur.js). L'AudioContext
     naît dans le geste de Greg (Safari le veut), avant la demande du micro. Le micro et le réveil du son ont chacun
     15 s : au-delà, le flux déjà obtenu est arrêté et la dictée revient au repos (« ne répond pas »). Une piste qui
     s'arrête d'elle-même appelle surFin. d : les doublures des essais (Ctx, mediaDevices, Noeud, attente). */
  function capteurNavigateur(surAudio, surFin, d = {}) {
    const g = globalThis, Ctx = d.Ctx || g.AudioContext || g.webkitAudioContext, Noeud = d.Noeud || g.AudioWorkletNode;
    const md = d.mediaDevices || (g.navigator && g.navigator.mediaDevices), attente = d.attente || ATTENTE_MICRO;
    if (!Ctx || !md || !md.getUserMedia) return Promise.reject(Object.assign(new Error("micro"), { name: "NotSupportedError" }));
    const ctx = new Ctx();
    const arreterFlux = (f) => { try { f.getTracks().forEach((t) => t.stop()); } catch {} };
    // Une étape bornée : au-delà du délai elle échoue ; ce qu'elle rend trop tard est passé à tard().
    const borner = (promesse, tard) => new Promise((ok, ko) => {
      let fini = false;
      const t = setTimeout(() => { fini = true; ko(Object.assign(new Error("délai"), { name: "TimeoutError" })); }, attente);
      promesse.then((v) => { if (fini) { if (tard) tard(v); return; } fini = true; clearTimeout(t); ok(v); },
        (e) => { if (fini) return; fini = true; clearTimeout(t); ko(e); });
    });
    // Le module du capteur se charge pendant que le micro s'ouvre.
    const module = Promise.resolve(ctx.audioWorklet.addModule("app/dictee-capteur.js"));
    module.catch(() => {});
    const demande = md.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    return borner(demande, arreterFlux)
      .then(async (flux) => {
        let fin = false;
        try {
          if (ctx.state === "suspended") await borner(Promise.resolve(ctx.resume()));
          await module;
          const source = ctx.createMediaStreamSource(flux);
          const noeud = new Noeud(ctx, "dictee-capteur", { processorOptions: { taux: TAUX } });
          const muet = ctx.createGain(); muet.gain.value = 0;
          noeud.port.onmessage = (e) => surAudio(new Int16Array(e.data));
          source.connect(noeud); noeud.connect(muet); muet.connect(ctx.destination);
          const pistes = flux.getAudioTracks ? flux.getAudioTracks() : flux.getTracks();
          pistes.forEach((t) => t.addEventListener("ended", () => { if (!fin && surFin) { fin = true; surFin(); } }));
          return { arreter() { fin = true; arreterFlux(flux); try { noeud.port.onmessage = null; source.disconnect(); } catch {} ctx.close().catch(() => {}); } };
        } catch (e) {
          fin = true;
          arreterFlux(flux);
          throw e;
        }
      })
      .catch((e) => { Promise.resolve(ctx.close()).catch(() => {}); throw e; });
  }

  globalThis.Dictee = { creer, capteurNavigateur, minuteur, niveaux, couperLong, TEXTES, TAILLE, MAX_OCTETS };
})();
