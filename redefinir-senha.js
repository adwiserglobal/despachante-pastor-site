const sb = window.despachanteSupabase;
const form = document.querySelector('#reset-form');
const subtitle = document.querySelector('#reset-subtitle');
const invalid = document.querySelector('#reset-invalid');
const message = document.querySelector('#auth-message');
const submit = document.querySelector('#reset-submit');

const params = new URLSearchParams(window.location.search);
const tokenHash = params.get('token_hash');
const recoveryTokenValid = Boolean(tokenHash && params.get('type') === 'recovery');

// Retira o token da barra de endereço e só o consome após o envio da nova senha.
if (recoveryTokenValid) window.history.replaceState({}, document.title, window.location.pathname);

function show(text, type) {
  message.textContent = text;
  message.className = 'auth-message show ' + type;
}

if (recoveryTokenValid) {
  subtitle.textContent = 'Escolha uma nova senha para a sua conta.';
  form.hidden = false;
  invalid.hidden = true;
} else {
  subtitle.textContent = '';
  invalid.hidden = false;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!recoveryTokenValid) return;
  const password = document.querySelector('#new-password').value;
  const confirm = document.querySelector('#confirm-password').value;
  if (password.length < 8) return show('A senha precisa ter pelo menos 8 caracteres.', 'error');
  if (password !== confirm) return show('As senhas não conferem.', 'error');

  submit.disabled = true;
  submit.textContent = 'Validando link…';
  try {
    const {error:verifyError} = await sb.auth.verifyOtp({token_hash:tokenHash,type:'recovery'});
    if (verifyError) throw verifyError;
    submit.textContent = 'Salvando…';
    const {error:updateError} = await sb.auth.updateUser({password});
    if (updateError) throw updateError;
    show('Senha alterada com sucesso! Redirecionando para o login…', 'success');
    await sb.auth.signOut();
    setTimeout(() => window.location.replace('/login.html'),1800);
  } catch(error) {
    submit.disabled = false;
    submit.textContent = 'Salvar nova senha';
    const expired = /expired|invalid|used|token/i.test(error?.message||'');
    show(expired ? 'Este link expirou ou já foi utilizado. Volte ao login e solicite um novo link.' : (error?.message||'Não foi possível alterar a senha. Tente novamente.'),'error');
  }
});
