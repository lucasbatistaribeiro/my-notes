#!/usr/bin/env bash
# Prepara uma VPS para sincronizar os cofres do My Notes: CouchDB, HTTPS e senhas geradas na hora.
# Uso: sudo bash instalar.sh [endereço]
# Rodar de novo atualiza o servidor e mantém as senhas e os cofres.
set -euo pipefail

PASTA=/opt/my-notes
# Só para testes, sem um endereço de verdade: MY_NOTES_CERTIFICADO=interno
CERTIFICADO=${MY_NOTES_CERTIFICADO:-}

etapa() { printf '\n\033[1m%s\033[0m\n' "$*"; }
aviso() { printf 'Atenção: %s\n' "$*" >&2; }
parar() { printf '\nNão deu para continuar: %s\n' "$*" >&2; exit 1; }
sorteio() { od -An -N"$1" -tx1 /dev/urandom | tr -d ' \n'; }

conferir_sistema() {
  [ "$(id -u)" = 0 ] || parar 'rode com sudo: sudo bash instalar.sh'
  [ -r /etc/os-release ] || parar 'este sistema não foi reconhecido. Use Ubuntu ou Debian.'
  # shellcheck disable=SC1091
  . /etc/os-release
  case "${ID:-}" in
    ubuntu | debian) ;;
    *) parar "este comando é para Ubuntu ou Debian, e o sistema é ${PRETTY_NAME:-outro}." ;;
  esac
}

ler_senhas() {
  DOMINIO='' ADMIN_USUARIO='' ADMIN_SENHA='' APP_USUARIO='' APP_SENHA=''
  if [ -f "$PASTA/.env" ]; then
    # shellcheck disable=SC1091
    . "$PASTA/.env"
  fi
}

escolher_endereco() {
  local sugestao resposta
  sugestao=${DOMINIO:-$(hostname -f 2>/dev/null || true)}
  [[ "$sugestao" == *.* ]] || sugestao=''
  if [ -n "${1:-}" ]; then
    DOMINIO=$1
  elif [ -t 0 ]; then
    printf '\nQual é o endereço desta VPS? Exemplo: sync.seudominio.com\n'
    read -r -p "Endereço${sugestao:+ [$sugestao]}: " resposta
    DOMINIO=${resposta:-$sugestao}
  else
    DOMINIO=$sugestao
  fi
  DOMINIO=${DOMINIO#https://}
  DOMINIO=${DOMINIO%%/*}
  DOMINIO=${DOMINIO,,}
  [[ "$DOMINIO" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$ ]] || parar "\"$DOMINIO\" não é um endereço válido. Use um domínio, como sync.seudominio.com, e não o número de IP."
}

conferir_endereco() {
  [ -z "$CERTIFICADO" ] || return 0
  local destino meus ip
  destino=$(getent ahosts "$DOMINIO" | awk '{print $1}' | sort -u || true)
  [ -n "$destino" ] || parar "$DOMINIO ainda não leva a lugar nenhum. Crie um registro DNS do tipo A com o IP desta VPS e espere alguns minutos."
  meus=" $(hostname -I) "
  for ip in $destino; do
    [[ "$meus" == *" $ip "* ]] && return 0
  done
  aviso "$DOMINIO leva a $(echo "$destino" | tr '\n' ' ')e esta VPS tem$meus. Se não for a mesma máquina, o HTTPS não vai funcionar."
}

conferir_portas() {
  # Na atualização, quem usa as portas é o próprio servidor.
  [ ! -f "$PASTA/compose.yaml" ] || return 0
  local porta
  for porta in 80 443; do
    if [ -n "$(ss -Hltn "sport = :$porta")" ]; then
      parar "outro programa já usa a porta $porta. Use uma VPS só para o My Notes ou pare esse programa."
    fi
  done
}

instalar_docker() {
  if docker compose version >/dev/null 2>&1; then return 0; fi
  etapa 'Instalando o Docker'
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -q
  apt-get install -y -q ca-certificates curl
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/$ID/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  cat >/etc/apt/sources.list.d/docker.sources <<FIM
Types: deb
URIs: https://download.docker.com/linux/$ID
Suites: ${UBUNTU_CODENAME:-$VERSION_CODENAME}
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
FIM
  apt-get update -q
  apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  systemctl enable --now docker >/dev/null 2>&1 || true
  docker compose version >/dev/null || parar 'o Docker não foi instalado.'
}

gravar_arquivos() {
  mkdir -p "$PASTA/dados" "$PASTA/certificados"
  # As notas ficam legíveis aqui dentro. Só o administrador da VPS entra.
  chmod 700 "$PASTA"
  # Nomes sorteados: o CouchDB bloqueia um usuário depois de muitas senhas erradas,
  # e um nome conhecido deixaria qualquer um bloquear o seu.
  : "${ADMIN_USUARIO:=admin-$(sorteio 4)}" "${ADMIN_SENHA:=$(sorteio 16)}"
  : "${APP_USUARIO:=notas-$(sorteio 4)}" "${APP_SENHA:=$(sorteio 16)}"
  (
    umask 077
    printf '%s=%s\n' DOMINIO "$DOMINIO" ADMIN_USUARIO "$ADMIN_USUARIO" ADMIN_SENHA "$ADMIN_SENHA" APP_USUARIO "$APP_USUARIO" APP_SENHA "$APP_SENHA" >"$PASTA/.env.novo"
    # Uma regra da pasta (ACL) pode valer mais que o umask.
    chmod 600 "$PASTA/.env.novo"
    mv "$PASTA/.env.novo" "$PASTA/.env"
  )

  # O nome vem antes de docker.ini, onde a imagem grava o administrador.
  cat >"$PASTA/couchdb.ini" <<'FIM'
[couchdb]
single_node = true

[chttpd]
require_valid_user = true
require_valid_user_except_for_up = true

[log]
level = warning
FIM

  # Pela internet só passa o que o app usa. O painel e a administração do CouchDB ficam fechados.
  cat >"$PASTA/Caddyfile" <<FIM
$DOMINIO {
${CERTIFICADO:+	tls internal
}	@app path_regexp ^/(_up|_session|my_notes(/.*)?|vault_[0-9a-f-]+(/.*)?)\$
	handle @app {
		reverse_proxy couchdb:5984
	}
	handle {
		respond 404
	}
}
FIM

  cat >"$PASTA/compose.yaml" <<'FIM'
name: my-notes
x-comum: &comum
  restart: unless-stopped
  logging:
    driver: json-file
    options: { max-size: 10m, max-file: '3' }
services:
  couchdb:
    <<: *comum
    image: couchdb:3.5
    environment:
      COUCHDB_USER: ${ADMIN_USUARIO}
      COUCHDB_PASSWORD: ${ADMIN_SENHA}
    volumes:
      - ./dados:/opt/couchdb/data
      - ./couchdb.ini:/opt/couchdb/etc/local.d/00-my-notes.ini
    healthcheck:
      test: ['CMD', 'curl', '-fsS', 'http://127.0.0.1:5984/_up']
      interval: 5s
      timeout: 5s
      retries: 24
  caddy:
    <<: *comum
    image: caddy:2
    depends_on:
      couchdb: { condition: service_healthy }
    ports: ['80:80', '443:443']
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - ./certificados:/data
FIM
}

# Pedido direto ao CouchDB, de dentro do contêiner. As senhas vão pela entrada, para não aparecerem na lista de processos.
couch() {
  local metodo=$1 caminho=$2 corpo=${3:-}
  {
    printf 'user = "%s:%s"\n' "$ADMIN_USUARIO" "$ADMIN_SENHA"
    printf 'request = "%s"\nurl = "http://127.0.0.1:5984%s"\n' "$metodo" "$caminho"
    printf 'header = "content-type: application/json"\n'
    [ -z "$corpo" ] || printf 'data = "%s"\n' "${corpo//\"/\\\"}"
  } | docker compose exec -T couchdb curl -sS -o /dev/null -w '%{http_code}' -K -
}

ligar() {
  etapa 'Ligando o servidor'
  cd "$PASTA"
  docker compose pull -q
  # Os arquivos montados podem ter mudado sem o Docker perceber.
  docker compose up -d --force-recreate --remove-orphans --quiet-pull
  local codigo
  codigo=$(couch PUT "/_users/org.couchdb.user:$APP_USUARIO" "{\"name\":\"$APP_USUARIO\",\"password\":\"$APP_SENHA\",\"roles\":[],\"type\":\"user\"}")
  case "$codigo" in
    201 | 202 | 409) ;; # 409: já existia
    *) parar "o CouchDB recusou o usuário do app (código $codigo)." ;;
  esac
}

conferir_https() {
  etapa 'Esperando o certificado HTTPS'
  local opcoes=(-fsS -o /dev/null --max-time 10 --resolve "$DOMINIO:443:127.0.0.1")
  [ -z "$CERTIFICADO" ] || opcoes+=(-k)
  for _ in $(seq 1 45); do
    if curl "${opcoes[@]}" "https://$DOMINIO/_up" 2>/dev/null; then return 0; fi
    sleep 2
  done
  docker compose logs --tail 15 caddy >&2 || true
  parar "o HTTPS não ficou pronto. Confira se $DOMINIO leva a esta VPS e se as portas 80 e 443 estão abertas no firewall do painel. Depois, rode o comando de novo."
}

mostrar() {
  (
    umask 077
    cat >"$PASTA/senhas.txt" <<FIM
Para conectar o app, em Configurações, Sincronização:
  Endereço:  $DOMINIO
  Usuário:   $APP_USUARIO
  Senha:     $APP_SENHA

Só para colocar um cofre na nuvem pela primeira vez:
  Usuário administrador:  $ADMIN_USUARIO
  Senha de administrador: $ADMIN_SENHA
FIM
    chmod 600 "$PASTA/senhas.txt"
  )
  etapa 'Pronto!'
  cat "$PASTA/senhas.txt"
  printf '\nGuarde num gerenciador de senhas. Para ver de novo: sudo cat %s/senhas.txt\n' "$PASTA"
}

principal() {
  conferir_sistema
  ler_senhas
  escolher_endereco "${1:-}"
  conferir_portas
  conferir_endereco
  instalar_docker
  gravar_arquivos
  ligar
  conferir_https
  mostrar
}

# No fim: um arquivo baixado pela metade não executa nada.
principal "$@"
