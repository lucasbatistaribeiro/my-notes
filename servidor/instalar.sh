#!/usr/bin/env bash
# Prepara uma VPS para sincronizar os cofres do My Notes: CouchDB, HTTPS e senhas geradas na hora.
# Uso: sudo bash instalar.sh [endereço]        prepara ou atualiza, mantendo as senhas e os cofres
#      sudo bash instalar.sh copiar [arquivo]  guarda os cofres do servidor num arquivo
#      sudo bash instalar.sh voltar <arquivo>  põe de volta os cofres de uma cópia
#      sudo bash instalar.sh trocar-senha      troca o usuário e a senha do app, se um aparelho for perdido
set -euo pipefail

PASTA=/opt/my-notes
# Existe enquanto uma troca de senha não termina.
TROCA=$PASTA/troca-de-senha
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

gravar_senhas() {
  (
    umask 077
    printf '%s=%s\n' DOMINIO "$DOMINIO" ADMIN_USUARIO "$ADMIN_USUARIO" ADMIN_SENHA "$ADMIN_SENHA" APP_USUARIO "$APP_USUARIO" APP_SENHA "$APP_SENHA" >"$PASTA/.env.novo"
    # Uma regra da pasta (ACL) pode valer mais que o umask.
    chmod 600 "$PASTA/.env.novo"
    mv "$PASTA/.env.novo" "$PASTA/.env"
  )
}

gravar_arquivos() {
  mkdir -p "$PASTA/dados" "$PASTA/certificados"
  # As notas ficam legíveis aqui dentro. Só o administrador da VPS entra.
  chmod 700 "$PASTA"
  # Nomes sorteados: o CouchDB bloqueia um usuário depois de muitas senhas erradas,
  # e um nome conhecido deixaria qualquer um bloquear o seu.
  : "${ADMIN_USUARIO:=admin-$(sorteio 4)}" "${ADMIN_SENHA:=$(sorteio 16)}"
  : "${APP_USUARIO:=notas-$(sorteio 4)}" "${APP_SENHA:=$(sorteio 16)}"
  gravar_senhas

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
couch_pede() {
  local metodo=$1 caminho=$2 corpo=${3:-}
  shift 3
  corpo=${corpo//\\/\\\\}
  {
    printf 'user = "%s:%s"\n' "$ADMIN_USUARIO" "$ADMIN_SENHA"
    printf 'request = "%s"\nurl = "http://127.0.0.1:5984%s"\n' "$metodo" "$caminho"
    printf 'header = "content-type: application/json"\n'
    [ -z "$corpo" ] || printf 'data = "%s"\n' "${corpo//\"/\\\"}"
  } | docker compose exec -T couchdb curl -sS "$@" -K -
}
# O código da resposta.
couch() { couch_pede "$1" "$2" "${3:-}" -o /dev/null -w '%{http_code}'; }
# O conteúdo da resposta.
couch_le() { couch_pede GET "$1" '' -f; }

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

precisa_do_servidor() {
  conferir_sistema
  if [ ! -f "$PASTA/compose.yaml" ] || [ ! -d "$PASTA/dados" ]; then
    parar 'o servidor ainda não foi instalado aqui. Rode antes: sudo bash instalar.sh'
  fi
  ler_senhas
}

copiar() {
  local destino=${1:-$PWD/my-notes-$(date +%Y-%m-%d-%H%M%S).tar.gz}
  [[ "$destino" == /* ]] || destino=$PWD/$destino
  precisa_do_servidor
  [ ! -e "$destino" ] || parar "já existe um arquivo em $destino."
  etapa 'Copiando os cofres'
  cd "$PASTA"
  # Parado, nada muda no meio da cópia. Os aparelhos esperam e continuam sozinhos.
  trap 'rm -f "$destino.parte"; docker compose up -d --wait' EXIT
  docker compose stop couchdb
  (umask 077 && tar --numeric-owner -czf "$destino.parte" dados .env)
  tar -tzf "$destino.parte" >/dev/null
  chmod 600 "$destino.parte"
  # Para quem usou sudo conseguir baixar o arquivo.
  [ -z "${SUDO_USER:-}" ] || chown "$SUDO_USER" "$destino.parte"
  mv "$destino.parte" "$destino"
  trap - EXIT
  docker compose up -d --wait
  printf '\nCópia pronta: %s\n' "$destino"
  printf 'Baixe para outro lugar: se ficar só aqui, ela se perde junto com a VPS.\nEla tem as notas e as senhas sem proteção. Guarde como guardaria as duas.\n'
}

revisao() { sed -n 's/.*"_rev":"\([^"]*\)".*/\1/p'; }
confere_codigo() { case "$1" in 200 | 201 | 202) ;; *) parar "o CouchDB recusou $2 (código $1)." ;; esac; }

# Cria o usuário do app ou, se ele já existe, dá a ele a senha atual.
gravar_usuario() {
  local caminho="/_users/org.couchdb.user:$APP_USUARIO" rev
  rev=$(couch_le "$caminho" 2>/dev/null | revisao || true)
  confere_codigo "$(couch PUT "$caminho" "{${rev:+\"_rev\":\"$rev\",}\"name\":\"$APP_USUARIO\",\"password\":\"$APP_SENHA\",\"roles\":[],\"type\":\"user\"}")" 'o usuário do app'
}

# Sem resposta, para tudo: uma lista vazia por engano deixaria os cofres sem ninguém.
bancos() {
  local todos
  todos=$(couch_le /_all_dbs) || parar 'o CouchDB não disse quais cofres tem. Rode o comando de novo.'
  grep -oE '"(my_notes|vault_[0-9a-f-]+)"' <<<"$todos" | tr -d '"' || true
}

# O usuário atual passa a abrir tudo o que o antigo abria, e o antigo deixa de existir.
# Primeiro os dois entram em tudo, e só depois o antigo sai: parar em qualquer ponto não deixa um cofre sem ninguém.
trocar_usuario() {
  local antigo=$1 lista banco regras rev velho novo
  gravar_usuario
  [ "$antigo" != "$APP_USUARIO" ] || return 0
  velho="\"$antigo\"" novo="\"$APP_USUARIO\""
  lista=$(bancos)
  for banco in $lista; do
    regras=$(couch_le "/$banco/_security")
    [[ "$regras" == *"$velho"* && "$regras" != *"$novo"* ]] || continue
    confere_codigo "$(couch PUT "/$banco/_security" "${regras/"$velho"/"$velho,$novo"}")" "o acesso a $banco"
  done
  gravar_senhas
  for banco in $lista; do
    regras=$(couch_le "/$banco/_security")
    [[ "$regras" == *"$velho,"* ]] || continue
    confere_codigo "$(couch PUT "/$banco/_security" "${regras/"$velho,"/}")" "o acesso a $banco"
  done
  [ "$(couch GET "/_users/org.couchdb.user:$antigo")" != 404 ] || return 0
  rev=$(couch_le "/_users/org.couchdb.user:$antigo" | revisao)
  confere_codigo "$(couch DELETE "/_users/org.couchdb.user:$antigo?rev=$rev")" 'tirar o usuário antigo'
}

trocar_senha() {
  precisa_do_servidor
  etapa 'Trocando o usuário e a senha do app'
  cd "$PASTA"
  local antigo=$APP_USUARIO novo_usuario='' nova_senha=''
  if [ -f "$TROCA" ]; then
    # Uma troca parou no meio: termina a mesma, para o usuário dela não ficar esquecido com acesso.
    printf 'Terminando uma troca que parou no meio. Se outro aparelho foi perdido depois dela, rode o comando mais uma vez.\n'
    { read -r antigo && read -r novo_usuario && read -r nova_senha; } <"$TROCA" || parar "não entendi $TROCA."
  else
    # O nome muda junto: o aparelho perdido continua tentando, e as senhas erradas dele bloqueariam os outros.
    novo_usuario=notas-$(sorteio 4) nova_senha=$(sorteio 16)
    (
      umask 077
      printf '%s\n' "$antigo" "$novo_usuario" "$nova_senha" >"$TROCA.novo"
      chmod 600 "$TROCA.novo"
      mv "$TROCA.novo" "$TROCA"
    )
  fi
  APP_USUARIO=$novo_usuario APP_SENHA=$nova_senha
  trocar_usuario "$antigo"
  rm -f "$TROCA"
  mostrar
  printf '\nEm cada aparelho que continua com você: Configurações, Sincronização, Mudar. O que foi perdido não entra mais.\n'
  printf 'As notas que já estavam nele continuam lá.\n'
}

# Desfaz uma volta que parou no meio.
desfazer() {
  aviso 'a cópia não foi posta. Voltando ao que estava antes.'
  docker compose stop couchdb || true
  if [ -d "$ANTES" ]; then
    rm -rf "$PASTA/dados"
    mv "$ANTES" "$PASTA/dados"
  fi
  cp -p "$VOLTA/env-atual" "$PASTA/.env"
  rm -rf "$VOLTA"
  docker compose up -d --wait
}

voltar() {
  local arquivo=${1:-} antigo resposta lista banco cofre
  [ -n "$arquivo" ] || parar 'diga qual é o arquivo da cópia: sudo bash instalar.sh voltar my-notes-….tar.gz'
  [[ "$arquivo" == /* ]] || arquivo=$PWD/$arquivo
  [ -f "$arquivo" ] || parar "não achei $arquivo."
  precisa_do_servidor
  printf '\nOs cofres do servidor vão ser trocados pelos da cópia. Os arquivos dos seus computadores não são apagados.\n'
  read -r -p 'Digite sim para continuar: ' resposta || true
  [ "$resposta" = sim ] || parar 'nada mudou.'

  etapa 'Abrindo a cópia'
  cd "$PASTA"
  VOLTA=$(mktemp -d "$PASTA/volta.XXXXXX")
  ANTES=$PASTA/dados-antes-$(date +%Y-%m-%d-%H%M%S)
  trap 'rm -rf "$VOLTA"' EXIT
  tar --numeric-owner -xzf "$arquivo" -C "$VOLTA" dados .env || parar 'este arquivo não é uma cópia do My Notes, ou está incompleto.'
  antigo=$(sed -n 's/^APP_USUARIO=//p' "$VOLTA/.env")
  [[ "$antigo" =~ ^[A-Za-z0-9_-]+$ ]] || parar 'este arquivo não é uma cópia do My Notes.'
  cp -p .env "$VOLTA/env-atual"

  etapa 'Pondo os cofres de volta'
  trap desfazer EXIT
  # Sem o Caddy, nenhum aparelho entra antes de tudo estar pronto.
  docker compose stop caddy couchdb
  mv dados "$ANTES"
  mv "$VOLTA/dados" dados
  docker compose up -d --wait couchdb
  # As senhas são as de agora: uma cópia antiga não devolve o acesso a um aparelho perdido.
  trocar_usuario "$antigo"
  # Com outro número, os aparelhos comparam tudo de novo. Sem isso, trocariam as notas novas pelas da cópia.
  lista=$(bancos)
  for banco in $lista; do
    [ "$banco" != my_notes ] || continue
    # Ainda sem nada: o próprio app dá o número quando entrar.
    [ "$(couch GET "/$banco/vault")" != 404 ] || continue
    cofre=$(couch_le "/$banco/vault")
    [[ "$cofre" =~ \"instance\":\"[^\"]*\" ]] || parar "o cofre $banco está incompleto."
    confere_codigo "$(couch PUT "/$banco/vault" "${cofre/"${BASH_REMATCH[0]}"/"\"instance\":\"$(cat /proc/sys/kernel/random/uuid)\""}")" "o cofre $banco"
  done
  trap - EXIT
  rm -rf "$VOLTA"
  docker compose up -d --wait
  mostrar
  printf '\nO que o servidor tinha antes ficou em %s. Quando conferir que está tudo certo, pode apagar.\n' "$ANTES"
}

# No fim: um arquivo baixado pela metade não executa nada.
case "${1:-}" in
  copiar) copiar "${2:-}" ;;
  voltar) voltar "${2:-}" ;;
  trocar-senha) trocar_senha ;;
  *) principal "$@" ;;
esac
