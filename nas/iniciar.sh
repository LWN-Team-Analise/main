#!/bin/sh
# ============================================================
#  Sobe o Atmosfera no NAS (o container chama este arquivo: nao mude de lugar)
#
#  1. traz a versao mais nova do ramo (RAMO, padrao main) do GitHub —
#     sem internet, segue com a que ja estava aqui;
#  2. instala as dependencias (so quando o package-lock.json mudou);
#  3. monta as telas (npm run build);
#  4. liga o servidor (core/server/servidor.js).
#
#  Se a versao nova nao montar, volta para a anterior e anota a que
#  falhou em .falhou — o servidor nao tenta essa de novo, so a proxima.
# ============================================================
set -u
cd /srv/codigo || exit 1
git config --global --add safe.directory '*'

RAMO="${RAMO:-main}"
ANTES="$(git rev-parse HEAD 2>/dev/null || true)"

if git fetch --quiet --depth 1 origin "$RAMO"; then
  NOVA="$(git rev-parse FETCH_HEAD)"
  FALHOU="$(cat .falhou 2>/dev/null || true)"
  if [ "$NOVA" != "$ANTES" ] && [ "$NOVA" != "$FALHOU" ]; then
    echo "[iniciar] versao nova: ${NOVA} (antes ${ANTES:-nenhuma})"
    git reset --quiet --hard "$NOVA"
  fi
else
  echo "[iniciar] sem acesso ao GitHub agora: segue com a versao que ja estava aqui"
fi

montar() {
  ASSINATURA="$(sha1sum package-lock.json | cut -d' ' -f1)"
  if [ ! -d node_modules ] || [ "$ASSINATURA" != "$(cat node_modules/.assinatura 2>/dev/null)" ]; then
    echo "[iniciar] instalando as dependencias..."
    npm ci --omit=dev --no-audit --no-fund || return 1
    echo "$ASSINATURA" > node_modules/.assinatura
  fi
  echo "[iniciar] montando as telas..."
  npm run build || return 1
}

if ! montar; then
  ATUAL="$(git rev-parse HEAD)"
  echo "[iniciar] a versao ${ATUAL} NAO montou"
  if [ -n "$ANTES" ] && [ "$ATUAL" != "$ANTES" ]; then
    echo "$ATUAL" > .falhou
    echo "[iniciar] voltando para ${ANTES}"
    git reset --quiet --hard "$ANTES"
    montar || exit 1
  else
    exit 1
  fi
fi

echo "[iniciar] ligando o servidor ($(git rev-parse --short HEAD))"
exec node core/server/servidor.js
