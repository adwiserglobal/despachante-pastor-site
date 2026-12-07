(() => {
  const sb = window.despachanteSupabase;
  const form = document.getElementById('portal-password-form');
  const feedback = document.getElementById('portal-password-feedback');
  const submit = document.getElementById('portal-password-submit');
  if (!sb || !form || !feedback || !submit) return;

  function showFeedback(message, tone) {
    feedback.textContent = message;
    feedback.dataset.tone = tone;
    feedback.classList.add('is-visible');
  }

  function clearFeedback() {
    feedback.textContent = '';
    feedback.removeAttribute('data-tone');
    feedback.classList.remove('is-visible');
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFeedback();

    const currentPassword = form.elements.currentPassword.value;
    const newPassword = form.elements.newPassword.value;
    const confirmPassword = form.elements.confirmPassword.value;

    if (newPassword.length < 8) {
      showFeedback('A nova senha precisa ter pelo menos 8 caracteres.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showFeedback('A confirmação não corresponde à nova senha.', 'error');
      form.elements.confirmPassword.focus();
      return;
    }
    if (currentPassword === newPassword) {
      showFeedback('Escolha uma senha diferente da senha atual.', 'error');
      return;
    }

    submit.disabled = true;
    submit.textContent = 'Atualizando senha...';
    try {
      const { data: sessionData, error: sessionError } = await sb.auth.getSession();
      if (sessionError) throw sessionError;
      const previousSession = sessionData?.session;

      const { data: userData, error: userError } = await sb.auth.getUser();
      if (userError) throw userError;
      const user = userData?.user;
      if (!user?.email || !user?.id || !previousSession) {
        throw new Error('Não foi possível identificar sua conta. Entre novamente e tente outra vez.');
      }

      const { data: reauthData, error: reauthError } = await sb.auth.signInWithPassword({
        email: user.email,
        password: currentPassword,
      });
      if (reauthError || reauthData?.user?.id !== user.id) {
        if (reauthData?.user?.id && reauthData.user.id !== user.id) {
          const { error: restoreError } = await sb.auth.setSession({
            access_token: previousSession.access_token,
            refresh_token: previousSession.refresh_token,
          });
          if (restoreError) {
            await sb.auth.signOut();
            window.location.replace('./login.html');
          }
        }
        throw new Error('A senha atual está incorreta. Sua senha não foi alterada.');
      }

      const { error } = await sb.auth.updateUser({
        password: newPassword,
        current_password: currentPassword,
      });
      if (error) {
        const raw = String(error.message || '').toLowerCase();
        if (raw.includes('current password') || raw.includes('password should be different') || raw.includes('invalid')) {
          throw new Error('A senha atual está incorreta ou a nova senha não foi aceita. Confira os dados e tente novamente.');
        }
        throw error;
      }

      form.reset();
      showFeedback('Senha alterada com sucesso. Use a nova senha no próximo acesso.', 'success');
    } catch (error) {
      console.error('[Despachante Configurações] Falha ao alterar senha:', error);
      showFeedback(error.message || 'Não foi possível alterar sua senha. Tente novamente.', 'error');
    } finally {
      submit.disabled = false;
      submit.textContent = 'Salvar nova senha';
    }
  });
})();
