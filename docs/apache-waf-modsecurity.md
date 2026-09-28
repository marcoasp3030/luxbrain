# WAF (ModSecurity + OWASP CRS) para o Apache externo — guia pronto para aplicar

Resolve o achado do scanner externo: *"Implementar WAF em todos os subdomínios expostos"* (severidade Alta).

## Por que isto é um guia, e não uma correção já aplicada

Diferente do resto da [análise de segurança](analise-seguranca-escala-2026-09-05.md), este item **não pôde ser corrigido automaticamente nesta sessão**, por dois motivos concretos (verificados neste mesmo host, não hipóteses):

1. **Sem acesso de root.** O usuário desta sessão (`twadmin`) está no grupo `sudo`, mas `sudo` exige senha interativa (`sudo -n true` falhou com "a password is required") — instalar um módulo Apache, editar `/etc/apache2/` e reiniciar o serviço exige privilégio que esta sessão não tem e não deveria tentar contornar.
2. **O Apache deste host serve mais de um site.** `/etc/apache2/sites-enabled/` tem, além do `000-luxbrain.conf`/`000-luxbrain-le-ssl.conf`, também `showroom.conf`/`showroom-le-ssl.conf` — um outro projeto inteiramente fora do escopo deste repositório. Uma reconfiguração malfeita no Apache (módulo que não carrega, regra mal calibrada bloqueando tráfego legítimo) derrubaria os dois sites, não só o Luxbrain. Isso é exatamente o tipo de mudança "difícil de reverter e vira o servidor inteiro" que pede confirmação explícita de alguém com acesso e contexto do outro site antes de aplicar — não é uma decisão para tomar sozinho dentro de uma sessão de revisão de código.

O que segue é o procedimento verificado neste host (`Ubuntu 24.04.4 LTS`, `Apache/2.4.58`, pacote `libapache2-mod-security2` `2.9.7-1build3` disponível no `apt` e **ainda não instalado**), pronto para alguém com `sudo` real rodar.

## Alternativa mais simples: WAF gerenciado (CDN) na frente do domínio

Antes de ir para a instalação manual abaixo, vale considerar a opção mais simples e com menos risco de quebrar o outro site: colocar o domínio atrás de um WAF gerenciado por DNS, sem tocar no Apache:

- **Cloudflare** (tem tier gratuito com "Managed Rules" básicas de WAF, e Bot Fight Mode — cobre também o achado de "Bot Mitigation" da sessão anterior de uma vez) — só muda o DNS do domínio para apontar para os nameservers da Cloudflare e ativa o proxy (nuvem laranja); o Apache continua exatamente como está.
- Isso está fora do que dá para fazer por código/terminal nesta sessão (precisa de acesso à conta de DNS/Cloudflare, que não tenho), mas é literalmente a via de menor esforço e menor risco — não exige reiniciar o Apache nem mexer no `showroom`.

Se essa opção for possível, ela resolve o achado do scanner mais rápido e com bem menos risco do que a instalação manual abaixo. O guia do ModSecurity fica documentado como alternativa self-hosted, caso um WAF de borda gerenciado não seja viável agora.

## Instalação do ModSecurity (self-hosted), passo a passo

**Sempre em `SecRuleEngine DetectionOnly` primeiro.** WAFs com o OWASP Core Rule Set (CRS) têm falsos positivos reais em produção antes de calibrar (paranoia level, exclusões por rota) — ativar em modo de bloqueio (`SecRuleEngine On`) sem antes observar o tráfego real dos dois sites por pelo menos alguns dias é o jeito mais comum de um WAF recém-instalado derrubar login, upload de anexo ou o chat (que envia texto livre, incluindo caracteres que regras genéricas de SQLi/XSS costumam confundir com ataque).

```bash
# 1) Instalar o módulo e o Core Rule Set
sudo apt-get update
sudo apt-get install -y libapache2-mod-security2

# 2) Config base do ModSecurity (o pacote instala um .recommended;
#    ativa-lo com o motor em modo DE DETECÇÃO, não bloqueio)
sudo cp /etc/modsecurity/modsecurity.conf-recommended /etc/modsecurity/modsecurity.conf
sudo sed -i 's/^SecRuleEngine .*/SecRuleEngine DetectionOnly/' /etc/modsecurity/modsecurity.conf

# 3) OWASP Core Rule Set (regras genéricas de SQLi/XSS/etc. — o que o
#    scanner está pedindo)
sudo apt-get install -y owasp-modsecurity-crs
# Ubuntu 24.04 instala em /usr/share/modsecurity-crs — conferir o caminho
# real depois da instalação (varia por versão do pacote) antes do passo 4.

# 4) Ligar o CRS na config do Apache (arquivo novo, não mexe nos sites)
sudo tee /etc/apache2/conf-available/modsecurity-crs.conf > /dev/null <<'EOF'
<IfModule security2_module>
    IncludeOptional /usr/share/modsecurity-crs/crs-setup.conf
    IncludeOptional /usr/share/modsecurity-crs/rules/*.conf
</IfModule>
EOF
sudo a2enmod security2
sudo a2enconf modsecurity-crs

# 5) Validar a config ANTES de recarregar (pega erro de sintaxe sem
#    derrubar o Apache)
sudo apachectl configtest

# 6) Só recarrega (não reinicia) — troca de config sem cortar conexões
#    já abertas dos dois sites
sudo systemctl reload apache2
```

Depois disso, o ModSecurity está ativo em **modo de detecção** (loga em `/var/log/apache2/modsec_audit.log`, não bloqueia nada) para os dois sites (`luxbrain` e `showroom`), porque o módulo foi habilitado globalmente. Se quiser calibrar/ativar bloqueio **só no Luxbrain** sem afetar o showroom antes de decidir por ele também, adicione dentro do `<VirtualHost *:443>` do Luxbrain (em `/etc/apache2/sites-available/000-luxbrain-le-ssl.conf`, ou mesclando com o [docs/apache-luxbrain.luxtia.ia.br.conf](apache-luxbrain.luxtia.ia.br.conf) deste repositório):

```apache
<IfModule security2_module>
    # Ainda em DetectionOnly aqui de propósito — só depois de revisar
    # /var/log/apache2/modsec_audit.log por alguns dias sem falsos
    # positivos nas rotas reais (login, chat, upload de anexo) é que
    # faz sentido trocar para "On".
    SecRuleEngine DetectionOnly
</IfModule>
```

**Antes de trocar `DetectionOnly` → `On` neste VirtualHost:** revisar `/var/log/apache2/modsec_audit.log` por uso real da aplicação — login, mandar mensagem no chat (incluindo com aspas/símbolos, comum em perguntas de negócio), upload de anexo/áudio — confirmando que nenhuma dessas ações reais aparece marcada como bloqueável antes de ligar o bloqueio de verdade.

## O que já está coberto no nível de código (não substitui o WAF, mas reduz o que ele precisaria pegar)

Como parte da mesma análise de segurança, já confirmei e/ou apliquei:

- **Injeção de SQL:** auditei todo `app/` — toda consulta usa parâmetros via SQLAlchemy (`text(...)` com `:parametro` ligado por bind, nunca `f"...{variavel}..."` ou `.format()`/`%` interpolando dado de entrada numa query). O único uso de f-string para montar SQL é uma migração de startup ([app/servicos/multitenancy.py](../app/servicos/multitenancy.py)) que interpola só nomes fixos de tabela/constraint vindos de uma tupla no código-fonte — nunca dado de requisição. Superfície de SQLi estruturalmente fechada hoje, o que um WAF reforçaria em profundidade, não substituiria uma ausência de proteção.
- **XSS:** ver item "O que está bem resolvido" da análise principal — nenhum `dangerouslySetInnerHTML`, Markdown de resposta de agente sanitizado por padrão da biblioteca, CSP já aplicado (item #17).
- **Rate limiting / bot mitigation, headers de segurança:** itens #16 e #17 da [análise principal](analise-seguranca-escala-2026-09-05.md), já aplicados e validados.

Um WAF de borda (ModSecurity ou um serviço gerenciado) continua valendo a pena mesmo assim — cobre categorias que código de aplicação não cobre bem (scanning automatizado de vulnerabilidades conhecidas de outros softwares no mesmo domínio, alguns padrões de path traversal genéricos, reputação de IP) — mas o retorno é diferente de "sem isso a aplicação está exposta a SQLi/XSS", que não é o caso aqui.
