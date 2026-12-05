(() => {
  const sb = window.despachanteSupabase;
  const button = document.getElementById('identity-pass-login-button');
  const message = document.getElementById('identity-pass-login-message');
  if (!sb || !button || !message) return;

  const logo = button.querySelector('img');
  const spinner = button.querySelector('.identity-pass-login-spinner');

  function showMessage(text, tone = 'error') {
    message.textContent = text;
    message.className = 'identity-pass-login-message is-visible ' + tone;
  }

  function setLoading(loading) {
    button.disabled = loading;
    button.classList.toggle('is-loading', loading);
    if (logo) logo.hidden = loading;
    if (spinner) spinner.hidden = !loading;
  }

  if (
    !window.isSecureContext ||
    typeof window.PublicKeyCredential === 'undefined' ||
    !navigator.credentials
  ) {
    button.disabled = true;
    button.title = 'Este navegador não oferece suporte a chaves de acesso.';
    showMessage('Este navegador não oferece suporte a chaves de acesso. Use seu e-mail e senha para entrar.', 'error');
  }

  button.addEventListener('click', async () => {
    if (button.disabled) return;
    setLoading(true);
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
      setLoading(false);
    }
  });
})();
