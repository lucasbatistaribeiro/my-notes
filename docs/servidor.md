# Sincronizar com um servidor seu

O My Notes pode sincronizar seus cofres entre computadores por um servidor que é só seu. O app não vem com nenhum servidor e não envia notas a mais ninguém. Sem isso, ele continua funcionando igual, só no seu computador.

> [!WARNING]
> A sincronização é nova. Tenha um backup das suas notas antes de ligar.

## O que é preciso

- **Uma VPS** com Ubuntu 22.04 ou mais novo, ou Debian 12 ou mais novo, só para isso. Uma simples, com 1 processador e 4 GB de memória, deve bastar para uso pessoal.
- **Um endereço** que leve a ela, como `sync.seudominio.com`. O número de IP não serve, porque o HTTPS precisa de um nome.

## 1. Apontar o endereço

**Com um domínio seu:** no lugar onde você cuida do domínio, crie um registro DNS:

| Tipo | Nome | Valor |
|---|---|---|
| `A` | `sync` | o IP da VPS |

Costuma valer em minutos, mas pode levar até um dia.

**Sem domínio, na Hostinger:** a VPS já vem com um nome, como `srv123456.hstgr.cloud`, que aparece na página dela no painel. Ele pode ser usado aqui.

Se o painel da VPS tiver um firewall ligado, deixe abertas as portas **80** e **443**.

## 2. Preparar a VPS

Abra o terminal da VPS. Na Hostinger, ele fica na página da VPS, no próprio navegador. Rode os dois comandos, um de cada vez:

```bash
curl -fsSLO https://raw.githubusercontent.com/lucasbatistaribeiro/my-notes/main/servidor/instalar.sh
```

```bash
sudo bash instalar.sh
```

Ele pergunta o endereço e faz o resto em alguns minutos: instala o Docker, o banco [CouchDB](https://couchdb.apache.org/) e o [Caddy](https://caddyserver.com/), que cuida do HTTPS. No fim, mostra os dados para usar no app:

- **usuário e senha**, para conectar cada computador;
- **usuário e senha de administrador**, só para colocar um cofre na nuvem pela primeira vez.

As senhas são geradas na sua VPS e não passam por mais ninguém. Guarde-as num gerenciador de senhas. Para ver de novo:

```bash
sudo cat /opt/my-notes/senhas.txt
```

## 3. Conectar o app

1. Abra **Configurações**, **Sincronização** e clique em **Conectar**.
2. Digite o endereço, o usuário e a senha.
3. Em **Cofre aberto**, clique em **Colocar na nuvem** e digite os dados de administrador. O app os usa só nessa hora e não guarda.

No outro computador, conecte do mesmo jeito. O cofre aparece em **Cofres no servidor**, com o botão para baixar.

## Segurança

- A conexão é sempre por HTTPS.
- Pela internet só respondem os cofres. O painel e a administração do banco ficam fechados, até para quem tem a senha.
- **As notas não são cifradas dentro da VPS.** Quem tem acesso de administrador a ela consegue ler, e isso inclui a empresa da hospedagem.
- Depois de cinco senhas erradas, o banco recusa aquele usuário por alguns minutos.

## Cuidar do servidor

**Atualizar:** baixe o comando de novo e rode, como no passo 2. As senhas e os cofres continuam os mesmos.

**Backup:** sincronizar não é backup, porque um arquivo apagado some dos dois lados. Guarde cópias das pastas dos cofres. Se a VPS se perder, prepare outra e coloque os cofres na nuvem de novo a partir do seu computador.

**Desligar:** este comando para o servidor e mantém os dados.

```bash
cd /opt/my-notes && sudo docker compose down
```

## Se algo der errado

| O que aparece | O que fazer |
|---|---|
| O endereço ainda não leva a lugar nenhum | Confira o registro DNS e espere alguns minutos |
| O HTTPS não ficou pronto | Veja se o endereço leva ao IP da VPS e se as portas 80 e 443 estão abertas. Depois, rode o comando de novo |
| Outro programa já usa a porta 80 ou 443 | A VPS já tem um site ou painel. Use uma só para o My Notes |
| O servidor recusou o usuário ou a senha | Compare com `senhas.txt`. Depois de várias tentativas, espere cinco minutos |
