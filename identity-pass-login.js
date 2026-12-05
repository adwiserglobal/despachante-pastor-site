(() => {
  const sb = window.despachanteSupabase;
  const button = document.getElementById('identity-pass-login-button');
  const message = document.getElementById('identity-pass-login-message');
  if (!sb || !button || !message) return;

  function showMessage(text, tone = 'error') {
    message.textContent = text;
    message.className = 'identity-pass-login-message is-visible ' + tone;
  }

  if (
    !window.isSecureContext ||
    typeof window.PublicKeyCredential === 'undefined' ||
    !navigator.credentials
  ) {
    button.disabled = true;
    showMessage('Este navegador não oferece suporte a chaves de acesso. Use seu e-mail e senha para entrar.', 'error');
  }

  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    button.classList.add('is-loading');
    button.textContent = 'Aguardando seu dispositivo...';
    message.textContent = '';
    message.className = 'identity-pass-login-message';
    try {
      if (typeof sb.auth.signInWithPasskey !== 'function') {
        throw new Error('Atualize a página para carregar a versão mais recente do sistema.');
      }
      const { data, error } = await sb.auth.signInWithPasskey();
      if (error) throw error;
      if (!data?.session) throw new Error('Não foi possível iniciar uma sessão válida.');
      window.PastorLoader?.show();
      window.location.replace('./portal.html');
    } catch (error) {
      console.error('[Despachante Identity Pass] Falha ao entrar:', error);
      const code = String(error?.code || '').toLowerCase();
      const raw = String(error?.message || '').toLowerCase();
      let text = error?.message || 'Não foi possível entrar com o Identity Pass.';
      if (code === 'passkey_disabled' || raw.includes('passkey_disabled')) {
        text = 'O Identity Pass ainda precisa ser ativado nas configurações de autenticação do Despachante Pastor. Por enquanto, entre com e-mail e senha.';
      } else if (error?.name === 'NotAllowedError') {
        text = 'A autenticação foi cancelada ou não foi concluída. Tente novamente ou entre com e-mail e senha.';
      } else if (raw.includes('no passkey') || raw.includes('not found') || raw.includes('no credentials')) {
        text = 'Nenhuma chave de acesso foi encontrada para este dispositivo. Entre com e-mail e senha.';
      }
      showMessage(text, 'error');
      button.disabled = false;
      button.classList.remove('is-loading');
      button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a5 5 0 0 0-5 5v2H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-2V8a5 5 0 0 0-5-5Zm-3 7V8a3 3 0 1 1 6 0v2H9Zm3 3.2a1.8 1.8 0 0 1 .9 3.36V18h-1.8v-2.44A1.8 1.8 0 0 1 12 13.2Z"/></svg>Continuar com Identity Pass';
    }
  });
})();
