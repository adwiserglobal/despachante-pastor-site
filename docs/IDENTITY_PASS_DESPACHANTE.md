# Identity Pass no Despachante Pastor

O Identity Pass desta aplicação é independente do Scoutly. Ele utiliza exclusivamente o Supabase Auth e as contas já existentes no projeto Despachante Pastor.

## Configuração obrigatória no Supabase

No projeto Despachante Pastor, abra **Authentication → Passkeys** e ative **Enable Passkey authentication**.

Use estes valores:

- **Relying Party Display Name:** Despachante Pastor
- **Relying Party ID:** despachantepastor.com.br
- **Relying Party Origins:** https://despachantepastor.com.br,https://www.despachantepastor.com.br

Configure o RP ID antes de cadastrar a primeira chave. Alterar esse domínio posteriormente invalida as passkeys já registradas.

## Fluxo do cliente

1. O cliente entra normalmente com e-mail e senha.
2. Na área do cliente, em Identity Pass, adiciona uma chave de acesso no dispositivo.
3. O navegador ou sistema operacional solicita biometria, PIN ou chave física.
4. Nos próximos acessos, a tela de login oferece Continuar com Identity Pass.
5. O cliente pode cadastrar outros dispositivos, renomear ou remover chaves na área do cliente.

As sessões continuam sendo sessões normais do Supabase Auth. Não há compartilhamento de usuários, banco, credenciais ou sessões com o Scoutly.

## Dependência do navegador

O portal carrega `@supabase/supabase-js` 2.120.0 com o opt-in experimental de passkeys habilitado. Passkeys exigem HTTPS e um navegador compatível. O login por e-mail e senha permanece disponível como alternativa.
