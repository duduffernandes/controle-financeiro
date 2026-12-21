# Configuração inicial — passo a passo

Siga na ordem. Nada aqui pede a chave secreta do Supabase nem senhas no chat.
Os e-mails reais **não** ficam neste repositório público: onde aparecer `EMAIL_DO_EDUARDO` e
`EMAIL_DA_CAMILA`, use os endereços verdadeiros só no painel do Supabase.

## 1. Supabase — autenticação

No painel do projeto **controle-financeiro-fernandes-wanderley**:

1. **Authentication → Sign In / Providers**
   - Desligue **Allow new users to sign up**.
   - Em **Email**: deixe ligado; desligue “Allow anonymous sign-ins” se aparecer.
2. **Authentication → URL Configuration**
   - **Site URL:** `https://duduffernandes.github.io/controle-financeiro/`
   - **Redirect URLs:** adicione `https://duduffernandes.github.io/controle-financeiro/`
3. **Authentication → Policies** (ou **Password**)
   - Tamanho mínimo: **12**. Requisitos: **letras minúsculas, maiúsculas e números**.
   - Ligue “Prevent use of leaked passwords” se estiver disponível no seu plano.
4. **Authentication → Multi-Factor**: confirme que **TOTP (App Authenticator)** está habilitado.

## 2. E-mail de recuperação de senha (SMTP do Gmail)

O e-mail padrão do Supabase só envia para membros da equipe do painel e no máximo 2 por hora.
Para a Camila também receber, use o Gmail do Eduardo como remetente:

1. Na Conta Google do Eduardo: **Segurança → Verificação em duas etapas** (precisa estar ligada).
2. Ainda em Segurança, procure **Senhas de app** → crie uma chamada “Supabase”. Copie os 16 caracteres.
   **Não** cole essa senha no chat.
3. No Supabase: **Authentication → Emails → SMTP Settings → Enable custom SMTP**
   - Sender email: o Gmail do Eduardo · Sender name: `Controle Financeiro FW`
   - Host: `smtp.gmail.com` · Port: `465` · Username: o Gmail do Eduardo
   - Password: a senha de app do passo 2 → **Save**.
4. **Authentication → Rate Limits**: deixe “emails per hour” em 30 (ou menos).

> O link de recuperação deve ser aberto **no mesmo aparelho e navegador** em que foi pedido.
> Se alguém ficar sem acesso, o Eduardo pode definir uma nova senha em
> **Authentication → Users → (usuário) → Reset password / Update user**.

## 3. Criar os dois usuários

**Authentication → Users → Add user → Create new user**, uma vez para cada pessoa:

- E-mail: `EMAIL_DO_EDUARDO` (depois `EMAIL_DA_CAMILA`)
- Senha forte (12+ caracteres, maiúsculas, minúsculas e números)
- Marque **Auto Confirm User** → **Create user**

## 4. Criar a casa (só pelo painel)

**SQL Editor → New query**, cole e troque os e-mails pelos verdadeiros → **Run**:

```sql
select private.bootstrap_household(
  'Casa Fernandes Wanderley',
  'EMAIL_DO_EDUARDO', 'Eduardo',
  'EMAIL_DA_CAMILA',  'Camila'
);
```

Isso cria a casa, define o Eduardo como administrador e aplica o padrão combinado:
**Eduardo vê (sem editar) os dados pessoais da Camila**. As outras opções ficam em Ajustes no app.

## 5. GitHub

No repositório `duduffernandes/controle-financeiro`:

1. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. **Settings → Advanced Security** (ou “Code security”): ligue **Secret Protection / Secret scanning**
   e **Push protection** (gratuitos em repositório público).
3. **Actions**: se aparecer um aviso pedindo para habilitar workflows, clique em habilitar.

A cada envio para a `main`, o GitHub roda lint, tipos e testes e só então publica o site.

## 6. Primeiro acesso (cada um no seu aparelho)

1. Abra `https://duduffernandes.github.io/controle-financeiro/` e entre.
2. **Ajustes → Verificação em duas etapas → Ativar agora**, leia o QR code com um app autenticador
   (Google Authenticator, Microsoft Authenticator…) e digite o código.
   Para o Eduardo é **obrigatório** para ver os dados da Camila e mudar permissões.
3. Instale o app:
   - **iPhone (Safari):** Compartilhar → “Adicionar à Tela de Início”.
   - **Android (Chrome):** menu ⋮ → “Instalar app”.
   - **Windows/Mac (Chrome/Edge):** ícone de instalar na barra de endereço.

## 7. Se o Supabase pausar

O plano gratuito pausa projetos com pouca atividade (cerca de 7 dias). O app mostrará erro de conexão.

1. Entre em **supabase.com/dashboard**, abra o projeto e clique em **Resume project** (Restaurar).
2. Aguarde alguns minutos até ficar “Healthy”.

A rotina **Manter Supabase ativo** (GitHub Actions) chama o banco 2 vezes por semana, mas **não é
garantia**. O GitHub desativa agendamentos em repositórios públicos sem commits por 60 dias:
nesse caso, vá em **Actions → Manter Supabase ativo → Enable workflow**.

## 8. Backup

Baixe um backup por mês (o recurso chega na Fase 7) e guarde fora do GitHub.
**Nunca** coloque backups neste repositório público.
