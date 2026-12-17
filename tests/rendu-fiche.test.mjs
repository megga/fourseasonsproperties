// La fiche d'un bien en JavaScript (templates/myproperties/rendu/fiche.mjs), fonction par fonction, face à
// scripts/myproperties_marbella_fiche.py. La garde à l'octet près, sur toutes les fiches des trois sites :
// tests/rendu-identique.test.mjs.
//
// Usage : node tests/rendu-fiche.test.mjs

import { echappe, detail, nombre, separe, etage, video, carteQuartier, corps, quatre } from "../templates/myproperties/rendu/fiche.mjs";

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

const QUARTIERS = {
  "Nueva Andalucía": { lat: 36.4966, lon: -4.959, precision: "zone" },
  "Sierra Blanca": { lat: 36.5134, lon: -4.9065, precision: "quartier" },
};
const BIEN = {
  slug: "marbella-villa-test",
  titre: "Villa Test",
  prix: "EUR 3’500’000",
  reference: "AB-12",
  adresse: "Nueva Andalucía, Marbella",
  categorie: "Maison",
  accroche: "Une accroche",
  description: ["Premier paragraphe.", ["titre", "Un titre"], ["liste", ["une", "deux"]], "Quatrième."],
  details: [["Chambres", "5"], ["Salles de bains", "4"], ["Surface habitable", "937 m²"], ["Quartier", "Nueva Andalucía"]],
  photos: [["marbella-villa-test-01.jpg", "Villa Test, photo 1"], ["marbella-villa-test-02.jpg", "Villa Test, photo 2"]],
  en: { titre: "Villa Test EN", details: [], photos: [] },
};
const OPTIONS = {
  quartiers: QUARTIERS,
  autreLangue: '<span aria-current="true">FR</span><a href="/en/property/marbella-villa-test" hreflang="en" lang="en">EN</a>',
  accroche: true,
  lieu: "Nueva Andalucía",
  domaine: "fspmarbella.com",
  logo: "/images/charte/logo-dark-mode-marbella.svg",
};

// Les cas du plan.
cas("937 m² → 937", nombre("937 m²") === "937" && nombre("67 m² (717 pi²)") === "67");
cas("un plan suit le nom du bien", separe({ slug: "v", photos: [["v-plan-1.jpg", "V, plan : sous-sol"], ["v-payment-plan-01.jpg", "x"]] }, "fr").plans.length === 1);
cas("Sous-sol", etage("Villa Olie, plan : sous-sol") === "Sous-sol");
cas("l'exposition se traduit", detail({ details: [["Exposition", "Sud-Ouest"]] }, "Exposition", "en") === "South-west");
cas("un tiret seul ne s'affiche pas", detail({ details: [["Parkings", "—"]] }, "Parkings", "fr") === null);
const c = corps({ ...BIEN, titre: `A & B "C" <d> l’été`, photos: [["a.jpg", `</script><b>`]] }, "fr", OPTIONS);
// BeautifulSoup ne garde pas &quot; : dans un texte, le guillemet reste tel quel ; dans un attribut qui porte un
// guillemet double et pas d'apostrophe droite, la valeur passe entre apostrophes.
cas("le titre est échappé comme en Python (texte)", c.includes(`<h1>A &amp; B "C" &lt;d&gt; l’été</h1>`));
cas("le titre est échappé comme en Python (attribut)", c.includes(`aria-label='Photos de A &amp; B "C" &lt;d&gt; l’été'`));
cas("la visionneuse ne ferme pas son script", !/<script[^>]*id="fm-photos"[^>]*>[^]*?<\/script><b>/.test(c) && c.includes("<\\/script>"));
cas("une seule photo et une vidéo : la même photo en affiche", corps({ ...BIEN, photos: [["a.jpg", ""]], videos: [["a.mp4", ""]] }, "fr", OPTIONS).includes('poster="/images/a.jpg"'));
cas("sans anglais, le français", corps({ ...BIEN, en: undefined }, "en", OPTIONS).includes(BIEN.titre));
cas("avec un jeton, le fond Mapbox", carteQuartier("Nueva Andalucía", QUARTIERS, "fr", "pk.test").includes("api.mapbox.com"));

// Le reste des fonctions reprises.
cas("echappe : comme html.escape", echappe(`&<>"'`) === "&amp;&lt;&gt;&quot;&#x27;");
cas("detail : la traduction anglaise d'abord", detail({ details: [["Chambres", "5"]], en: { details: ["Five"] } }, "Chambres", "en") === "Five");
cas("detail : absent, null", detail({ details: [] }, "Chambres", "fr") === null);
cas("nombre : sans m², tel quel", nombre("5") === "5" && nombre("") === "" && nombre("1’200 m²") === "1’200");
cas("separe : la légende anglaise remplace la française",
  separe({ slug: "v", photos: [["v-1.jpg", "fr"]], en: { photos: ["en"] } }, "en").photos[0][1] === "en");
cas("video : la première déposée, pas un lien", video({ videos: [["https://x/y.mp4", ""], ["v.mp4", ""]] }) === "v.mp4" && video({}) === null);
cas("carte : sans quartier connu, rien", carteQuartier("Ailleurs", QUARTIERS, "fr") === "");
cas("carte : sans jeton, OpenStreetMap", carteQuartier("Sierra Blanca", QUARTIERS, "fr").includes("openstreetmap.org/export/embed.html?bbox=-4.9465,36.4984,-4.8665,36.5284&amp;layer=mapnik"));
cas("carte Mapbox : la couche d'eau comme urllib.parse.quote", carteQuartier("Sierra Blanca", QUARTIERS, "fr", "pk.test").includes(
  "light-v11/static/-4.9065,36.5134,13/1280x416@2x?addlayer=%7B%22id%22%3A%22eau%22%2C%22type%22%3A%22fill%22%2C%22source%22%3A%22composite%22%2C%22source-layer%22%3A%22water%22%2C%22paint%22%3A%7B%22fill-color%22%3A%22%2372a5f1%22%7D%7D&amp;before_layer=waterway-label&amp;attribution=false&amp;logo=false&amp;access_token=pk.test"));

// Les corrections de la relecture.
cas("une clé du prototype n'est pas un quartier", carteQuartier("constructor", QUARTIERS, "fr") === "" && carteQuartier("toString", QUARTIERS, "fr", "pk.test") === "");
cas("une catégorie « constructor » reste telle quelle en anglais", corps({ ...BIEN, categorie: "constructor" }, "en", OPTIONS).includes("<span>constructor</span>"));
cas("une exposition « constructor » reste telle quelle", detail({ details: [["Exposition", "constructor-toString"]] }, "Exposition", "en") === "Constructor-tostring");
cas("lieu imposé : une annonce sans adresse ne lève pas", (() => { try { const { adresse, ...sans } = BIEN; return corps(sans, "fr", OPTIONS).includes('<p class="fm-lieu">Nueva Andalucía</p>'); } catch { return false; } })());
// Valeurs données par f"{x:.4f}" de .venv/bin/python (3.12.13) : l'égalité arrondit vers le chiffre pair.
cas("quatre : comme :.4f de Python", JSON.stringify([36.03125, -4.96875, 36.4966 - 0.026, -4.959 + 0.07, 0, -0, -0.00001, 0.00005, 123456.78125, 2.5e-5].map(quatre))
  === JSON.stringify(["36.0312", "-4.9688", "36.4706", "-4.8890", "0.0000", "-0.0000", "-0.0000", "0.0001", "123456.7812", "0.0000"]));
cas("la carte arrondit 36.03125 comme Python", carteQuartier("Pile", { Pile: { lat: 36.03125, lon: -4.96875, precision: "quartier" } }, "fr", "pk.test").includes("static/-4.9688,36.0312,13/"));

// La forme de BeautifulSoup.
const f = corps(BIEN, "fr", OPTIONS);
cas("attributs dans l'ordre alphabétique, img fermée", f.includes('<img alt="Villa Test, photo 1" src="/images/marbella-villa-test-01.jpg"/>'));
cas("hidden devient hidden=\"\"", f.includes('<ul class="fm-suite" hidden=""><li>une</li><li>deux</li></ul>'));
cas("viewBox en minuscules, path fermé", f.includes('viewbox="0 0 24 24"><path d="M3.5 11L12 4l8.5 7v9h-17z"></path></svg>'));
cas("le domaine au pied", f.includes('<footer class="mb-pied"><p>fspmarbella.com</p>'));
cas("le logo donné", f.includes('src="/images/charte/logo-dark-mode-marbella.svg"'));
cas("le JSON de la visionneuse comme json.dumps", f.includes('<script id="fm-photos" type="application/json">[["/images/marbella-villa-test-01.jpg", "Villa Test, photo 1"], ["/images/marbella-villa-test-02.jpg", "Villa Test, photo 2"]]</script>'));
cas("le titre anglais en anglais", corps(BIEN, "en", OPTIONS).includes("<h1>Villa Test EN</h1>"));
cas("sans accroche demandée, pas d'accroche", !corps(BIEN, "fr", { ...OPTIONS, accroche: false }).includes("fm-accroche"));
cas("une apostrophe et un guillemet : &quot;", corps({ ...BIEN, photos: [[`a.jpg`, `l'"x"`]] }, "fr", OPTIONS).includes(`alt="l'&quot;x&quot;"`));

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
for (const e of echecs) console.log(`  ÉCHEC : ${e}`);
if (echecs.length) process.exit(1);
