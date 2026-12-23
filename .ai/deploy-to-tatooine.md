# Deploying to Tatooine

Releases are deployed from Kraken (`https://kraken.skelstar.io`), not by hand.

- Merging to `main` runs `.github/workflows/release.yml`, which builds `ghcr.io/skelstar/blocky-shooter` and publishes a GitHub Release (`v<version>`) with `release.json`. Add a `release:patch`, `release:major` or `release:skip` label to the PR to change the version bump (no label = minor).
- In Kraken, open Blocky Shooter and press Deploy. Deploying restarts the game, so players are disconnected for a moment and the match resets.
- Manifests live in `Tatooine-Configuration` under `deployments/blocky-shooter/k8s/`. If Kraken is down, edit `newTag` and `digest` in `kustomization.yaml` there.
- Run exactly one replica (match state is in memory). LAN only: do not add it to the Cloudflare tunnel, it has no password.
