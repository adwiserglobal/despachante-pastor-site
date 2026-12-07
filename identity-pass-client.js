(() => {
  const sb = window.despachanteSupabase;
  const section = document.getElementById('identity-pass-section');
  if (!sb || !section) return;

  const enableButton = document.getElementById('identity-pass-enable');
  const statusTitle = document.getElementById('identity-pass-status-title');
  const statusText = document.getElementById('identity-pass-status');
  const devicesRoot = document.getElementById('identity-pass-devices');
  let credentials = [];
  let busy = false;
  let featureEnabled = true;

  const browserSupportsPasskeys = () =>
    window.isSecureContext &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    !!navigator.credentials;

  function setStatus(title, message, tone = '') {
    statusTitle.textContent = title;
    statusText.textContent = message;
    statusText.dataset.tone = tone;
  }

  function isFeatureDisabled(error) {
    return String(error?.code || '').toLowerCase() === 'passkey_disabled' || String(error?.message || '').toLowerCase().includes('passkey_disabled');
  }

  function explainError(error) {
    const code = String(error?.code || '').toLowerCase();
    const message = String(error?.message || '').toLowerCase();
    if (code === 'passkey_disabled' || message.includes('passkey_disabled')) {
      return 'O Identity Pass está pronto nesta área, mas precisa ser ativado nas configurações de autenticação do Despachante Pastor.';
    }
    if (error?.name === 'NotAllowedError') {
      return 'A operação foi cancelada ou não foi concluída no dispositivo. Tente novamente.';
    }
    if (message.includes('not supported') || message.includes('unsupported')) {
      return 'Este navegador ou dispositivo não oferece suporte a chaves de acesso.';
    }
    if (message.includes('not authenticated') || message.includes('session')) {
      return 'Sua sessão expirou. Entre novamente para gerenciar seus dispositivos.';
    }
    return error?.message || 'Não foi possível concluir a operação. Tente novamente.';
  }

  function formatDate(value) {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('pt-BR');
  }

  function makeAction(label, className, callback) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = label;
    button.addEventListener('click', callback);
    return button;
  }

  function renderCredentials() {
    devicesRoot.replaceChildren();
    if (!credentials.length) {
      const empty = document.createElement('div');
      empty.className = 'identity-pass-empty';
      empty.textContent = 'Nenhum dispositivo cadastrado. Adicione uma chave de acesso para entrar sem digitar sua senha.';
      devicesRoot.appendChild(empty);
      enableButton.textContent = 'Adicionar dispositivo';
      return;
    }

    const heading = document.createElement('div');
    heading.className = 'identity-pass-devices-heading';
    const count = document.createElement('strong');
    count.textContent = credentials.length === 1 ? '1 dispositivo vinculado' : credentials.length + ' dispositivos vinculados';
    heading.appendChild(count);
    devicesRoot.appendChild(heading);

    credentials.forEach((credential) => {
      const row = document.createElement('article');
      row.className = 'identity-pass-device';
      const icon = document.createElement('span');
      icon.className = 'identity-pass-device-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = '<svg viewBox="0 0 24 24"><rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M9 18h6"/></svg>';

      const details = document.createElement('div');
      details.className = 'identity-pass-device-copy';
      const name = document.createElement('strong');
      name.textContent = credential.friendly_name || 'Chave de acesso';
      const meta = document.createElement('small');
      const created = formatDate(credential.created_at);
      const used = formatDate(credential.last_used_at);
      meta.textContent = [created ? 'Adicionado em ' + created : '', used ? 'Último uso em ' + used : ''].filter(Boolean).join(' · ') || 'Chave vinculada à sua conta';
      details.append(name, meta);

      const actions = document.createElement('div');
      actions.className = 'identity-pass-device-actions';
      actions.append(
        makeAction('Renomear', 'identity-pass-text-button', () => renameCredential(credential)),
        makeAction('Remover', 'identity-pass-remove-button', () => removeCredential(credential))
      );
      row.append(icon, details, actions);
      devicesRoot.appendChild(row);
    });

    enableButton.textContent = 'Adicionar outro dispositivo';
  }

  async function refreshCredentials() {
    if (!featureEnabled) {
      enableButton.disabled = true;
      setStatus('Identity Pass ainda não ativado', 'A equipe precisa concluir a ativação nas configurações de autenticação do Despachante Pastor.', 'error');
      return;
    }
    if (!browserSupportsPasskeys()) {
      enableButton.disabled = true;
      setStatus('Chaves de acesso indisponíveis', 'Use um navegador atualizado em uma conexão segura (HTTPS) e tente novamente.', 'error');
      return;
    }
    if (typeof sb.auth.passkey?.list !== 'function') {
      enableButton.disabled = true;
      setStatus('Atualização necessária', 'Não foi possível carregar o recurso de chaves de acesso. Atualize a página e tente novamente.', 'error');
      return;
    }

    enableButton.disabled = true;
    setStatus('Verificando dispositivos...', 'Consultando as chaves de acesso vinculadas à sua conta.');
    try {
      const { data, error } = await sb.auth.passkey.list();
      if (error) throw error;
      credentials = Array.isArray(data) ? data : [];
      renderCredentials();
      setStatus(
        credentials.length ? 'Identity Pass ativo' : 'Proteja seu acesso',
        credentials.length
          ? 'Você pode entrar usando qualquer um dos dispositivos vinculados a esta conta.'
          : 'Nenhuma chave foi cadastrada ainda. A ativação leva apenas alguns instantes.',
        credentials.length ? 'success' : ''
      );
      enableButton.disabled = busy;
    } catch (error) {
      console.error('[Despachante Identity Pass] Falha ao listar chaves:', error);
      if (isFeatureDisabled(error)) featureEnabled = false;
      setStatus('Não foi possível carregar os dispositivos', explainError(error), 'error');
      devicesRoot.replaceChildren();
      enableButton.disabled = true;
    }
  }

  async function addCredential() {
    if (busy || !browserSupportsPasskeys()) return;
    busy = true;
    enableButton.disabled = true;
    enableButton.textContent = 'Aguardando seu dispositivo...';
    setStatus('Confirme no seu dispositivo', 'Siga a solicitação de biometria, PIN ou chave de segurança exibida pelo navegador.');
    try {
      const { data, error } = await sb.auth.registerPasskey();
      if (error) throw error;
      setStatus('Identity Pass ativado', 'A chave de acesso foi vinculada à sua conta com sucesso.', 'success');
      await refreshCredentials();
    } catch (error) {
      console.error('[Despachante Identity Pass] Falha ao cadastrar chave:', error);
      if (isFeatureDisabled(error)) featureEnabled = false;
      setStatus('Não foi possível ativar', explainError(error), 'error');
    } finally {
      busy = false;
      enableButton.disabled = !browserSupportsPasskeys() || !featureEnabled;
      if (credentials.length) enableButton.textContent = 'Adicionar outro dispositivo';
      else enableButton.textContent = 'Adicionar dispositivo';
    }
  }

  async function renameCredential(credential) {
    if (busy) return;
    const current = credential.friendly_name || 'Chave de acesso';
    const next = window.prompt('Como deseja identificar este dispositivo?', current);
    if (next === null) return;
    const friendlyName = next.trim().slice(0, 80);
    if (!friendlyName) {
      window.alert('Informe um nome para o dispositivo.');
      return;
    }
    busy = true;
    enableButton.disabled = true;
    try {
      const { error } = await sb.auth.passkey.update({
        passkeyId: credential.id,
        friendlyName,
      });
      if (error) throw error;
      setStatus('Nome atualizado', 'O dispositivo foi renomeado.', 'success');
      await refreshCredentials();
    } catch (error) {
      console.error('[Despachante Identity Pass] Falha ao renomear chave:', error);
      setStatus('Não foi possível renomear', explainError(error), 'error');
    } finally {
      busy = false;
      enableButton.disabled = !browserSupportsPasskeys() || !featureEnabled;
    }
  }

  async function confirmIdentityWithPasskey() {
    const { data: beforeData, error: beforeError } = await sb.auth.getSession();
    if (beforeError) throw beforeError;
    const previousSession = beforeData?.session;
    const expectedUserId = previousSession?.user?.id;
    if (!previousSession || !expectedUserId) {
      throw new Error('Sua sessão expirou. Entre novamente antes de remover um dispositivo.');
    }

    const { data, error } = await sb.auth.signInWithPasskey();
    if (error) throw error;
    const verifiedUserId = data?.user?.id || data?.session?.user?.id;

    if (!data?.session || verifiedUserId !== expectedUserId) {
      const { error: restoreError } = await sb.auth.setSession({
        access_token: previousSession.access_token,
        refresh_token: previousSession.refresh_token,
      });
      if (restoreError) {
        await sb.auth.signOut();
        window.location.replace('./login.html');
        throw new Error('A conta confirmada foi diferente da conta aberta. Entre novamente para continuar.');
      }
      throw new Error('A passkey confirmada pertence a outra conta. Nenhum dispositivo foi removido.');
    }
  }

  async function removeCredential(credential) {
    if (busy) return;
    const name = credential.friendly_name || 'este dispositivo';
    if (!window.confirm('Para remover ' + name + ', você precisará confirmar sua identidade com uma passkey. Deseja continuar?')) return;
    busy = true;
    enableButton.disabled = true;
    setStatus('Confirme sua identidade', 'Use uma passkey da sua conta para autorizar a remoção deste dispositivo.');
    try {
      await confirmIdentityWithPasskey();
      const { error } = await sb.auth.passkey.delete({ passkeyId: credential.id });
      if (error) throw error;
      setStatus('Dispositivo removido', 'Sua identidade foi confirmada e a chave de acesso foi desvinculada da conta.', 'success');
      await refreshCredentials();
    } catch (error) {
      console.error('[Despachante Identity Pass] Falha ao remover chave:', error);
      setStatus('Não foi possível remover', explainError(error), 'error');
    } finally {
      busy = false;
      enableButton.disabled = !browserSupportsPasskeys() || !featureEnabled;
    }
  }

  enableButton.addEventListener('click', addCredential);

  (async () => {
    const { data, error } = await sb.auth.getSession();
    if (error || !data.session) {
      setStatus('Entre novamente', 'Sua sessão não está ativa. Faça login para gerenciar suas chaves de acesso.', 'error');
      enableButton.disabled = true;
      return;
    }
    await refreshCredentials();
  })();
})();
