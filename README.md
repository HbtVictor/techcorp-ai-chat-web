# TechCorp · Interface Chat — Phi-3.5-Financial

Interface web de chat pour interroger le modèle **Phi-3.5-Financial** servi par **Ollama**.
Livrable de la filière **DEV WEB** — Challenge IA TechCorp.

Stack : **Next.js 15 (App Router) + TypeScript**, streaming temps réel, zéro dépendance UI externe.

---

## 1. Prérequis

- **Node.js 18.18+** (20 LTS recommandé)
- Le serveur **Ollama** de l'équipe INFRA accessible, avec le modèle chargé
  (vérifier avec `ollama list`)

## 2. Installation

```bash
npm install
cp .env.local.example .env.local
```

Éditer `.env.local` :

```ini
OLLAMA_BASE_URL=http://localhost:11434   # ou http://IP_INFRA:11434
OLLAMA_MODEL=phi3.5-financial            # nom EXACT vu dans `ollama list`
```

## 3. Lancement

```bash
npm run dev      # développement  -> http://localhost:3000
# ou
npm run build && npm start   # production
```

L'indicateur en haut à droite passe au **vert** quand Ollama répond et que le
modèle est trouvé.

---

## 4. Architecture

```
Navigateur ──fetch──> /api/chat (Route Handler Next.js) ──fetch──> Ollama /api/chat
            <─stream NDJSON───────────────────────────── <─stream NDJSON──
```

- `app/page.tsx` — interface de chat (client) : état des messages, lecture du
  flux NDJSON token par token, bouton **Stop**, relevé de performance.
- `app/api/chat/route.ts` — **proxy de streaming** : reçoit l'historique, appelle
  Ollama en mode `stream`, relaie le flux tel quel au navigateur.
- `app/api/health/route.ts` — vérifie qu'Ollama est joignable et que le modèle existe.

### Pourquoi un proxy serveur et pas un appel direct à Ollama ?

1. **CORS** — Ollama n'autorise pas par défaut les appels depuis un navigateur
   (origine différente). Le passage par notre propre route élimine le problème.
2. **Sécurité** — l'URL/port du serveur d'inférence n'est jamais exposée côté client.
3. **Souplesse** — basculer Ollama → Triton → serveur maison ne touche qu'**un seul
   fichier** (`route.ts`), l'interface ne change pas.

### Streaming

Ollama renvoie du **NDJSON** (un objet JSON par ligne). Le client bufferise les
morceaux reçus, découpe sur `\n`, parse chaque ligne et concatène
`message.content` au fur et à mesure → effet « machine à écrire ».
Le dernier objet (`done: true`) fournit `eval_count` et `eval_duration`, utilisés
pour afficher **latence**, **tokens** et **débit (tok/s)** — utile pour les tests
de performance des équipes IA/INFRA.

---

## 5. Choix techniques (justification)

| Choix | Raison |
|------|--------|
| Next.js App Router | Route Handlers = proxy + UI dans un seul projet, déploiement simple |
| TypeScript | fiabilité sur le parsing du flux, livrable plus robuste |
| Aucune lib UI (CSS maison) | zéro dépendance fragile, installation rapide, contrôle total du rendu |
| Streaming NDJSON natif | pas de SDK, lecture directe du flux Ollama via `fetch` |
| `AbortController` | bouton Stop = annulation propre, propagée jusqu'à Ollama |

---

## 6. Dépannage

| Symptôme | Cause probable | Solution |
|----------|----------------|----------|
| Indicateur rouge « hors ligne » | Ollama éteint / mauvaise URL | démarrer Ollama, vérifier `OLLAMA_BASE_URL` |
| Indicateur ambre « introuvable » | nom de modèle erroné | `ollama list` puis corriger `OLLAMA_MODEL` |
| Erreur 502 à l'envoi | serveur INFRA injoignable | vérifier réseau/port, pare-feu |
| Pas de réponse réseau | Ollama sur une autre machine | exposer Ollama (`OLLAMA_HOST=0.0.0.0`) côté INFRA |

---

## 7. Passer à Triton ou un serveur maison

Seul `app/api/chat/route.ts` est à adapter : remplacer l'URL et le format du
payload/réponse par celui du serveur cible. L'interface reste inchangée.
