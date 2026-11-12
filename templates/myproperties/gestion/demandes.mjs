// Les demandes d'information des fiches, reçues par le site lui-même.
//
// Le formulaire « Demande d'information » d'une fiche postait vers
// l'hébergement d'origine du gabarit : rien n'arrivait à Grégory. Depuis le
// 12.11.2026 (Julien : plus aucune trace du gabarit d'origine), il poste ici,
// sur /api/demande, et la demande est rangée dans R2 sous
// « demandes/<jour>/<horodatage>-<hasard>.json ». Le « / » de la clé la tient
// hors de fichier() de _worker.js : une demande n'est jamais servie.
//
// N'est reçue que la demande d'un visiteur admis : entré sur le site avec son
// mot de passe, ou sur la fiche privée dont il a celui-là. Le formulaire n'est
// visible que derrière ces portes ; ce qui arrive d'ailleurs est refusé.
//
// Importé par _worker.js. Le navigateur envoie en arrière-plan et attend du
// JSON (js/myproperties-site.js) ; sans JavaScript, le formulaire poste et la
// réponse ramène le visiteur sur la page.

export const CHEMIN_DEMANDE = "/api/demande";

const COURRIEL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export async function recevoirDemande(request, env, { admis }) {
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }
  let form;
  try {
    form = await request.formData();
  } catch {
    return repondre(request, 400, "Requête illisible.");
  }
  const champ = (...noms) => {
    for (const nom of noms) {
      const v = form.get(nom);
      if (v != null) return String(v).trim();
    }
    return "";
  };
  const demande = {
    nom: champ("Nom", "nom"),
    email: champ("Email", "email"),
    telephone: champ("Telephone", "telephone"),
    chemin: champ("chemin"),
    langue: champ("langue") === "en" ? "en" : "fr",
  };
  if (!/^\/[^/\\]/.test(demande.chemin) && demande.chemin !== "/") demande.chemin = "/";

  if (!(await admis(demande.chemin))) return repondre(request, 403, "Accès refusé.");
  if (!demande.nom || demande.nom.length > 120 || demande.email.length > 200 || !COURRIEL.test(demande.email)
      || demande.telephone.length > 40 || demande.chemin.length > 300) {
    return repondre(request, 400, "Champs invalides.");
  }
  if (!env.PHOTOS) return repondre(request, 503, "Le stockage des demandes n'est pas relié.");

  const recue = new Date().toISOString();
  const hasard = Array.from(crypto.getRandomValues(new Uint8Array(4)), (o) => o.toString(16).padStart(2, "0")).join("");
  const cle = `demandes/${recue.slice(0, 10)}/${recue.replace(/[:.]/g, "-")}-${hasard}.json`;
  await env.PHOTOS.put(cle, new TextEncoder().encode(JSON.stringify({ ...demande, recue })),
    { httpMetadata: { contentType: "application/json" } });
  return repondre(request, 201, null, demande.chemin);
}

function repondre(request, statut, erreur, retour) {
  if ((request.headers.get("Accept") || "").includes("application/json")) {
    return new Response(JSON.stringify(erreur ? { erreur } : { ok: true }), {
      status: statut,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  if (erreur) {
    return new Response(erreur, { status: statut, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  return new Response(null, { status: 303, headers: { Location: retour || "/", "Cache-Control": "no-store" } });
}
