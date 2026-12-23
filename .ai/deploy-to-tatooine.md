# Deploy Blocky Shooter to Tatooine

Instructions for whoever (person or agent) installs this on Tatooine's k3s cluster.

## The app

- Repo: `https://github.com/skelstar/blocky-shooter` (public), branch `main`, `Dockerfile` at the root
- One Node process on port **3000**: serves the game at `/`, WebSocket at `/ws`, health check at `/healthz`
- No database, volume, secrets or environment variables
- Player list is held in memory, so run **exactly one replica**
- LAN only for now. **Do not add it to the Cloudflare tunnel**: it has no password

Use the local-registry method (like `activity-summary`): built on Tatooine, not managed by FluxCD.

## 1. Get the source

```bash
mkdir -p /home/skelstar/deployments/blocky-shooter
cd /home/skelstar/deployments/blocky-shooter
git clone https://github.com/skelstar/blocky-shooter.git src
cd src
test -f server/server.js && echo OK || echo "STOP: the server code has not been pushed to GitHub"
```

## 2. Build and push the image

```bash
TAG=$(git rev-parse --short HEAD)
docker build -t localhost:5000/blocky-shooter:$TAG .
docker push localhost:5000/blocky-shooter:$TAG
echo $TAG
```

## 3. Create the manifest

Save as `/home/skelstar/deployments/blocky-shooter/k8s/manifests.yaml`, replacing `TAG` with the value from step 2.

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: blocky-shooter
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: blocky-shooter
  namespace: blocky-shooter
spec:
  replicas: 1
  strategy:
    type: Recreate
  selector:
    matchLabels:
      app: blocky-shooter
  template:
    metadata:
      labels:
        app: blocky-shooter
    spec:
      containers:
        - name: blocky-shooter
          image: localhost:5000/blocky-shooter:TAG
          ports:
            - containerPort: 3000
          readinessProbe:
            httpGet: { path: /healthz, port: 3000 }
          livenessProbe:
            httpGet: { path: /healthz, port: 3000 }
            periodSeconds: 30
          resources:
            requests: { cpu: 20m, memory: 48Mi }
            limits: { memory: 192Mi }
---
apiVersion: v1
kind: Service
metadata:
  name: blocky-shooter
  namespace: blocky-shooter
spec:
  selector:
    app: blocky-shooter
  ports:
    - port: 3000
      targetPort: 3000
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: blocky-shooter
  namespace: blocky-shooter
spec:
  ingressClassName: traefik
  tls:
    - hosts:
        - blocky-shooter.skelstar.io   # uses the default wildcard certificate
  rules:
    - host: blocky-shooter.skelstar.io
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: blocky-shooter
                port:
                  number: 3000
```

## 4. Apply

```bash
kubectl apply -f /home/skelstar/deployments/blocky-shooter/k8s/manifests.yaml
kubectl -n blocky-shooter rollout status deployment/blocky-shooter
```

## 5. Add the DNS record (by hand)

In Unifi: Settings → Routing → DNS, add `blocky-shooter.skelstar.io` → `192.168.1.71`.

## 6. Check it works

```bash
curl -s --resolve blocky-shooter.skelstar.io:443:192.168.1.71 https://blocky-shooter.skelstar.io/healthz   # expect: ok
```

Then open `https://blocky-shooter.skelstar.io` in two browser windows. Each should list the other in the lobby.

## 7. Record it

In the `Tatooine-Configuration` repo, commit the manifest to `deployments/blocky-shooter/k8s/manifests.yaml` and add a Blocky Shooter row to the "Deployed Apps" table. Don't add a FluxCD Kustomization.

## Updating later

```bash
cd /home/skelstar/deployments/blocky-shooter/src && git pull
TAG=$(git rev-parse --short HEAD)
docker build -t localhost:5000/blocky-shooter:$TAG . && docker push localhost:5000/blocky-shooter:$TAG
kubectl -n blocky-shooter set image deployment/blocky-shooter blocky-shooter=localhost:5000/blocky-shooter:$TAG
```

Then put the new tag in the manifest and commit it. Restarting the pod briefly disconnects players; their browsers reconnect by themselves.
