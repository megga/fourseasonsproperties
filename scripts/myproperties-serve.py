#!/usr/bin/env python3
"""Sert le clone en local avec la résolution d'URL de Cloudflare Pages.

Depuis que les liens internes n'ont plus d'extension (myproperties-liens.py), un
« python -m http.server » renvoie 404 sur « /about » : il cherche un fichier de
ce nom. Ce serveur ajoute le « .html » manquant, comme le fait Pages, et sert
index.html pour un répertoire. Il n'existe que pour la relecture locale.

Il redirige aussi « /about.html » sur « /about », comme Pages le fait par
défaut. Sans cela, chaque page paraissait accessible à deux adresses en local,
et l'on pouvait en conclure qu'il fallait écrire des redirections — alors que
l'hébergeur s'en charge déjà. Voir myproperties-hebergement.py, qui n'écrit donc pas de
_redirects.

CE QU'IL NE SAIT PAS FAIRE. Il ne joue pas _worker.js : les fiches des mandats
off-market répondent 200 en local, là où Pages demande un mot de passe. Vérifier
leur protection demande un déploiement, ou de lire le worker.

Usage : python3 scripts/myproperties-serve.py [templates/myproperties] [port]
"""
import http.server, os, sys, urllib.parse

ROOT = sys.argv[1] if len(sys.argv) > 1 else "templates/myproperties"
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8099


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.redirige_extension():
            return
        super().do_GET()

    def do_HEAD(self):
        if self.redirige_extension():
            return
        super().do_HEAD()

    def redirige_extension(self):
        """« /about.html » renvoie sur « /about », comme le fait Pages."""
        chemin, _, reste = self.path.partition("?")
        if not chemin.endswith(".html"):
            return False
        nu = chemin[:-len(".html")]
        if nu.endswith("/index"):
            nu = nu[:-len("index")]
        self.send_response(301)
        self.send_header("Location", nu + (("?" + reste) if reste else ""))
        self.end_headers()
        return True

    def translate_path(self, path):
        p = super().translate_path(path)
        # L'ordre compte : « blog.html » l'emporte sur le dossier « blog/ », comme
        # sur Pages, qui sert un fichier sans slash final et un index de dossier
        # avec. Tester le dossier d'abord ferait échouer /blog, qui est les deux.
        if os.path.isfile(p):
            return p
        if os.path.isfile(p + ".html"):
            return p + ".html"
        return p


os.chdir(ROOT)
print(f"http://127.0.0.1:{PORT}  ({ROOT})")
http.server.HTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
