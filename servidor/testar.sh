#!/usr/bin/env bash
# Instala o servidor de verdade numa máquina descartável e confere. Roda no GitHub Actions, nunca numa VPS em uso.
set -uo pipefail
[ "${CI:-}" = true ] || { echo 'Este teste mexe no sistema inteiro. Ele só roda no GitHub Actions.'; exit 1; }
aqui=$(cd "$(dirname "$0")" && pwd)
falhas=0
confere() { if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FALHA $1: esperado $3, veio $2"; falhas=$((falhas + 1)); fi; }
export MY_NOTES_CERTIFICADO=interno
D=notas.exemplo.test
echo "127.0.0.1 $D" >>/etc/hosts

bash "$aqui/instalar.sh" 203.0.113.5 >/dev/null 2>&1; confere 'recusa um número de IP' $? 1
[ ! -e /opt/my-notes ]; confere 'e não deixa nada para trás' $? 0
bash "$aqui/instalar.sh" "https://$D/" || { echo 'FALHA instalar. Quem usa as portas:'; ss -Hltnp '( sport = :80 or sport = :443 )'; exit 1; }
# shellcheck disable=SC1091
. /opt/my-notes/.env
pede() { local quem=$1; shift; curl -sk -o /tmp/corpo -w '%{http_code}' ${quem:+-u "$quem"} "$@"; }
app="$APP_USUARIO:$APP_SENHA"; admin="$ADMIN_USUARIO:$ADMIN_SENHA"; url="https://$D"
json=(-H 'content-type: application/json')
V="vault_$(cat /proc/sys/kernel/random/uuid)"

confere 'sem senha, nada' "$(pede '' "$url/_session")" 401
confere 'senha errada, nada' "$(pede "$APP_USUARIO:errada" "$url/_session")" 401
confere 'o usuário do app entra' "$(pede "$app" "$url/_session")" 200
grep -q "\"name\":\"$APP_USUARIO\"" /tmp/corpo; confere 'e o servidor diz quem é' $? 0
grep -q '_admin' /tmp/corpo; confere 'sem ser administrador' $? 1
pede "$admin" "$url/_session" >/dev/null; grep -q '_admin' /tmp/corpo; confere 'o administrador é' $? 0
confere 'o http vai para o https' "$(curl -s -o /dev/null -w '%{http_code}' "http://$D/_session")" 308
for caminho in /_utils/ /_all_dbs /_users/_all_docs /_node/_local/_config /_config /_replicate '/%5Fall_dbs' '/my_notes/../_all_dbs' '/vault_a/%2e%2e/_all_dbs'; do
  confere "fechado, até para o administrador: $caminho" "$(pede "$admin" --path-as-is "$url$caminho")" 404
done
confere 'o CouchDB não aparece fora do proxy' "$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://127.0.0.1:5984/_up")" 000

# O que o app faz ao colocar um cofre na nuvem.
confere 'o app não cria cofres' "$(pede "$app" -X PUT "$url/$V")" 401
confere 'o administrador cria' "$(pede "$admin" -X PUT "$url/$V")" 201
confere 'e libera para o app' "$(pede "$admin" -X PUT "${json[@]}" -d "{\"members\":{\"names\":[\"$APP_USUARIO\"]}}" "$url/$V/_security")" 200
head -c 20971520 /dev/urandom | base64 -w0 >/tmp/grande
{ printf '{"path":"a.bin","_attachments":{"conteudo":{"content_type":"application/octet-stream","data":"'; cat /tmp/grande; printf '"}}}'; } >/tmp/doc
confere 'um arquivo de 20 MB passa' "$(pede "$app" -X PUT "${json[@]}" --data-binary @/tmp/doc "$url/$V/file_1")" 201
confere 'e volta' "$(pede "$app" "$url/$V/file_1/conteudo")" 200
base64 -d /tmp/grande | cmp -s - /tmp/corpo; confere 'igual' $? 0
antes=$(date +%s)
(sleep 3; pede "$app" -X PUT "${json[@]}" -d '{"path":"b.md","content":"oi"}' "$url/$V/file_2" >/dev/null) &
seq=$(curl -sk -u "$app" "$url/$V/_changes?limit=0&descending=true" | grep -o '"last_seq":"[^"]*' | cut -d'"' -f4)
confere 'a espera por mudanças funciona' "$(pede "$app" "$url/$V/_changes?feed=longpoll&timeout=50000&since=$seq")" 200
durou=$(($(date +%s) - antes)); [ "$durou" -ge 2 ] && [ "$durou" -lt 15 ]; confere "e responde quando algo muda (${durou}s)" $? 0
wait

confere 'as senhas só para o administrador da máquina' "$(stat -c %a /opt/my-notes /opt/my-notes/.env /opt/my-notes/senhas.txt | tr '\n' ' ')" '700 600 600 '
ps aux >/tmp/processos; docker compose --project-directory /opt/my-notes logs >/tmp/registros 2>&1
grep -qF -e "$ADMIN_SENHA" -e "$APP_SENHA" /tmp/processos /tmp/registros; confere 'e fora dos registros e dos processos' $? 1

cp /opt/my-notes/.env /tmp/env
bash "$aqui/instalar.sh" </dev/null >/dev/null || falhas=$((falhas + 1))
cmp -s /tmp/env /opt/my-notes/.env; confere 'rodar de novo mantém endereço e senhas' $? 0
confere 'e os cofres' "$(pede "$app" "$url/$V/file_2")" 200
systemctl restart docker; sleep 5
for _ in $(seq 1 30); do [ "$(pede "$app" "$url/$V/file_2")" = 200 ] && break; sleep 2; done
confere 'depois de reiniciar, volta sozinho' "$(pede "$app" "$url/$V/file_2")" 200
# Cópia, aparelho perdido e volta.
confere 'o cofre ganha um número' "$(pede "$app" -X PUT "${json[@]}" -d '{"schemaVersion":1,"instance":"antes","name":"Diário \"A\" & cia"}' "$url/$V/vault")" 201
cd /tmp || exit 1
bash "$aqui/instalar.sh" copiar /tmp/copia.tar.gz || falhas=$((falhas + 1))
confere 'a cópia é só de quem a fez' "$(stat -c %a /tmp/copia.tar.gz)" 600
bash "$aqui/instalar.sh" copiar /tmp/copia.tar.gz >/dev/null 2>&1; confere 'e outra não passa por cima dela' $? 1
confere 'depois da cópia, o servidor volta a responder' "$(pede "$app" "$url/$V/file_2")" 200
rev=$(grep -o '"_rev":"[^"]*' /tmp/corpo | cut -d'"' -f4)
confere 'uma nota muda depois da cópia' "$(pede "$app" -X PUT "${json[@]}" -d "{\"_rev\":\"$rev\",\"path\":\"b.md\",\"content\":\"mudou\"}" "$url/$V/file_2")" 201

bash "$aqui/instalar.sh" trocar-senha || falhas=$((falhas + 1))
# shellcheck disable=SC1091
. /opt/my-notes/.env
novo="$APP_USUARIO:$APP_SENHA"
confere 'o aparelho perdido não entra mais' "$(pede "$app" "$url/$V/file_2")" 401
confere 'com a senha nova, entra' "$(pede "$novo" "$url/$V/file_2")" 200

# A troca de senha para no meio, em cada pedido ao CouchDB. Com dois cofres, um deles já pode ter mudado.
W="vault_$(cat /proc/sys/kernel/random/uuid)"
confere 'um segundo cofre' "$(pede "$admin" -X PUT "$url/$W")" 201
confere 'liberado para o app' "$(pede "$admin" -X PUT "${json[@]}" -d "{\"members\":{\"names\":[\"$APP_USUARIO\"]}}" "$url/$W/_security")" 200
mkdir -p /tmp/falso
docker_real=$(command -v docker)
cat >/tmp/falso/docker <<FIM
#!/usr/bin/env bash
if [[ "\$*" == *' exec '* ]]; then
  n=\$((\$(cat /tmp/falso/pedidos) + 1)); echo \$n >/tmp/falso/pedidos
  [ \$n -lt "\$PARA_EM" ] || exit 1
fi
exec $docker_real "\$@"
FIM
chmod +x /tmp/falso/docker
paradas=0 sem_acesso=0
for parada in $(seq 1 30); do
  velho="$APP_USUARIO:$APP_SENHA"
  echo 0 >/tmp/falso/pedidos
  if PARA_EM=$parada PATH="/tmp/falso:$PATH" bash "$aqui/instalar.sh" trocar-senha >/dev/null 2>&1; then break; fi
  paradas=$((paradas + 1))
  # shellcheck disable=SC1091
  . /opt/my-notes/.env
  for cofre in "$V" "$W"; do [ "$(pede "$APP_USUARIO:$APP_SENHA" "$url/$cofre")" = 200 ] || sem_acesso=$((sem_acesso + 1)); done
  bash "$aqui/instalar.sh" trocar-senha >/dev/null || falhas=$((falhas + 1))
  # shellcheck disable=SC1091
  . /opt/my-notes/.env
  for cofre in "$V" "$W"; do [ "$(pede "$APP_USUARIO:$APP_SENHA" "$url/$cofre")" = 200 ] || sem_acesso=$((sem_acesso + 1)); done
  [ "$(pede "$velho" "$url/$V")" = 401 ] || sem_acesso=$((sem_acesso + 1))
done
[ "$paradas" -ge 5 ]; confere "a troca de senha para no meio em $paradas pontos" $? 0
confere 'e nenhum cofre fica sem acesso, nem o aparelho perdido continua entrando' "$sem_acesso" 0
[ ! -e /opt/my-notes/troca-de-senha ]; confere 'e não sobra nada da troca' $? 0
# shellcheck disable=SC1091
. /opt/my-notes/.env
novo="$APP_USUARIO:$APP_SENHA"

echo | bash "$aqui/instalar.sh" voltar /tmp/copia.tar.gz >/dev/null 2>&1; confere 'sem confirmar, nada volta' $? 1
echo sim | bash "$aqui/instalar.sh" voltar /tmp/copia.tar.gz || falhas=$((falhas + 1))
confere 'a cópia volta, com a senha nova' "$(pede "$novo" "$url/$V/file_2")" 200
grep -q '"content":"oi"' /tmp/corpo; confere 'e com o texto de antes' $? 0
confere 'o aparelho perdido continua fora' "$(pede "$app" "$url/$V/file_2")" 401
pede "$novo" "$url/$V/vault" >/dev/null
grep -q '"instance":"antes"' /tmp/corpo; confere 'os aparelhos percebem que o servidor voltou no tempo' $? 1
grep -qF 'Diário \"A\" & cia' /tmp/corpo; confere 'e o nome do cofre fica igual' $? 0
echo lixo >/tmp/ruim; echo sim | bash "$aqui/instalar.sh" voltar /tmp/ruim >/dev/null 2>&1; confere 'um arquivo que não é cópia é recusado' $? 1
confere 'e o servidor continua de pé' "$(pede "$novo" "$url/$V/file_2")" 200
if [ "$falhas" != 0 ]; then echo "$falhas falha(s)"; exit 1; fi
echo 'Tudo certo'
