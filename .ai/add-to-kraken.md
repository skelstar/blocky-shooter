# Add Blocky Shooter to Kraken

A plan for an AI agent working on Tatooine.

## Goal

Releases of `skelstar/blocky-shooter` show up in Kraken (`kraken.skelstar.io`) and are deployed from there, like Strength Day.

## Where things stand (23 December 2026)

- The game runs in the `blocky-shooter` namespace at `https://blocky-shooter.skelstar.io`, applied by hand from a local-registry image (`localhost:5000/blocky-shooter:<sha>`). See `deploy-to-tatooine.md`.
- DNS is already set up.
- It is one Node process on port 3000 (`/`, `/ws`, `/healthz`). No database, volume or app secrets. Match state is in memory.

## Rules

- Follow `CLAUDE.md` in `Tatooine-Configuration`, and `docs/kraken/` there.
- Make changes on a branch and open a pull request. **Ask Sean before merging either one**: merging to `main` in `Tatooine-Configuration` changes the live cluster.
- Run exactly one replica.
- LAN only. Do not add it to the Cloudflare tunnel: it has no password.
- Never print or commit the pull secret or any token.
- Switching over restarts the game, so ask Sean whether anyone is playing first.

## 1. Release workflow (repo `blocky-shooter`)

Add `.github/workflows/release.yml`, copied from `skelstar/strength-day` with these changes:

- `IMAGE: ghcr.io/skelstar/blocky-shooter`
- `paths-ignore`: `**.md` and `.ai/**`
- Replace the Install and Build steps with `npm ci --prefix server` and `node --check server/server.js`
- Remove `cache: npm` and use Node 24
- In `release.json`, `project` is `"blocky-shooter"`; keep the image key `app` and `migrations: false`
- Release title: `blocky-shooter $VERSION`
- Update the comments that mention Strength Day

The existing `Dockerfile` needs no change.

After Sean merges, wait for the run to finish. Download `release.json` from release `v1.0.0` and note the image digest.

## 2. Pull secret

The manifest below expects `ghcr-pull-secret` in the namespace. Copy it from another app without displaying it:

```bash
kubectl -n strength-day get secret ghcr-pull-secret -o jsonpath='{.data.\.dockerconfigjson}' | base64 -d \
  | kubectl -n blocky-shooter create secret generic ghcr-pull-secret \
      --type=kubernetes.io/dockerconfigjson --from-file=.dockerconfigjson=/dev/stdin
```

## 3. Config (repo `Tatooine-Configuration`, one pull request)

**`deployments/blocky-shooter/k8s/manifests.yaml`**: start from the manifest in `blocky-shooter/.ai/deploy-to-tatooine.md`, keeping the names, labels, probes, resources, `Recreate` strategy and ingress (including `tls`). Then:

- On the Namespace, add the annotation `kustomize.toolkit.fluxcd.io/prune: disabled`
- Set the image to `ghcr.io/skelstar/blocky-shooter` with no tag
- Add `imagePullSecrets: [{ name: ghcr-pull-secret }]`

**`deployments/blocky-shooter/k8s/kustomization.yaml`**, using the digest from step 1:

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - manifests.yaml
images:
  - name: ghcr.io/skelstar/blocky-shooter
    newTag: 1.0.0
    digest: sha256:REPLACE
```

**`deployments/flux-system/k8s/kustomizations.yaml`**: add a `blocky-shooter` entry copied from `strength-day` (with `wait: true` and `timeout: 5m`).

**`deployments/kraken/k8s/projects.yaml`**: add

```yaml
  - name: blocky-shooter
    repo: skelstar/blocky-shooter
    environments:
      production:
        overlay: deployments/blocky-shooter/k8s
        kustomization: blocky-shooter
        warning: >-
          Deploying restarts the game server: players are disconnected for a moment and the match resets.
    parts:
      - name: app
        description: Game server (Node)
        image: ghcr.io/skelstar/blocky-shooter
        deployment:
          production: blocky-shooter/blocky-shooter
```

**`deployments/kraken/k8s/rbac.yaml`**: add a `kraken-app-reader` RoleBinding for namespace `blocky-shooter`, like the others.

**`CLAUDE.md`**: add Blocky Shooter to "Deployed Apps" and "Tracked Apps".

## 4. Switch over

After Sean merges, register the Flux Kustomization by hand (that file is not watched):

```bash
kubectl apply -f - <<'EOF'
apiVersion: kustomize.toolkit.fluxcd.io/v1
kind: Kustomization
metadata:
  name: blocky-shooter
  namespace: flux-system
spec:
  interval: 5m
  sourceRef:
    kind: GitRepository
    name: tatooine-config
  path: ./deployments/blocky-shooter/k8s
  prune: true
  wait: true
  timeout: 5m
EOF
```

Flux takes over the existing objects, so there is nothing to delete first. Kraken restarts by itself when `projects.yaml` changes.

## 5. Check

```bash
kubectl -n flux-system get kustomization blocky-shooter     # Ready: True
kubectl -n blocky-shooter get deployment blocky-shooter -o jsonpath='{.spec.template.spec.containers[0].image}'   # ghcr.io/...@sha256:...
curl -s --resolve blocky-shooter.skelstar.io:443:192.168.1.71 https://blocky-shooter.skelstar.io/healthz   # ok
```

Then ask Sean to check that Kraken shows Blocky Shooter 1.0.0 as running. If Kraken can't read the releases, its GitHub token probably needs access to `skelstar/blocky-shooter`; only Sean can change that.

## 6. Tidy up

In a pull request on `blocky-shooter`, replace `.ai/deploy-to-tatooine.md` with a short note that releases are deployed from Kraken, and delete this file. The `src/` checkout and local-registry image on Tatooine can then go.
