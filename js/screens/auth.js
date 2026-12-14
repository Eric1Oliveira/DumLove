// Onboarding de primeiro acesso + autenticação (entrar, criar conta, recuperar senha).
import { sb } from '../lib/supabase.js';
import { icon, heartFilled } from '../lib/icons.js';
import { $, $$, toast, setLoading, escapeHtml } from '../lib/ui.js';
import { reload } from '../lib/store.js';

const ONBOARDED_KEY = 'dl:onboarded';
const redirectTo = location.origin + location.pathname;

const SLIDES = [
  { icon: 'heart', title: 'A história de vocês, num só lugar', text: 'Guarde memórias, planeje sonhos e acompanhe cada dia ao lado de quem você ama.' },
  { icon: 'clock', title: 'Cada data importa', text: 'Um contador mostra há quanto tempo vocês caminham juntos — e o que vem por aí.' },
  { icon: 'gallery', title: 'Memórias que ficam', text: 'Fotos e momentos reunidos num espaço privado e seguro, só de vocês dois.' },
];

export function renderAuth(appEl) {
  if (!localStorage.getItem(ONBOARDED_KEY)) renderOnboarding(appEl);
  else renderAuthForm(appEl);
}

function renderOnboarding(appEl) {
  appEl.innerHTML = `
    <div class="onb">
      <div class="onb-slides" id="onbSlides">
        ${SLIDES.map((s) => `
          <div class="onb-slide">
            <div class="onb-art">${icon(s.icon)}</div>
            <h2 class="display">${escapeHtml(s.title)}</h2>
            <p>${escapeHtml(s.text)}</p>
          </div>`).join('')}
      </div>
      <div class="onb-foot">
        <div class="onb-dots">${SLIDES.map((_, i) => `<i class="${i === 0 ? 'active' : ''}"></i>`).join('')}</div>
        <button class="btn btn-primary btn-lg btn-block" id="onbNext">Continuar</button>
      </div>
    </div>`;

  const slides = $('#onbSlides', appEl);
  const dots = $$('.onb-dots i', appEl);
  const btn = $('#onbNext', appEl);
  let idx = 0;

  const update = () => {
    idx = Math.round(slides.scrollLeft / slides.clientWidth);
    dots.forEach((d, i) => d.classList.toggle('active', i === idx));
    btn.textContent = idx >= SLIDES.length - 1 ? 'Começar' : 'Continuar';
  };
  slides.addEventListener('scroll', update, { passive: true });

  btn.addEventListener('click', () => {
    if (idx >= SLIDES.length - 1) {
      localStorage.setItem(ONBOARDED_KEY, '1');
      renderAuthForm(appEl);
    } else {
      slides.scrollTo({ left: (idx + 1) * slides.clientWidth, behavior: 'smooth' });
    }
  });
}

function renderAuthForm(appEl, mode = 'login') {
  appEl.innerHTML = `
    <div class="auth-screen">
      <div class="auth-wrap animate-in">
        <div class="auth-brand">
          <img src="assets/icons/icon-192.png" alt="DumLove" width="76" height="76">
          <h1 class="display">DumLove</h1>
          <p>${mode === 'forgot' ? 'Recupere o acesso à sua conta' : 'Entre no espaço de vocês'}</p>
        </div>
        <div id="authBody"></div>
      </div>
    </div>`;
  mountBody($('#authBody', appEl), appEl, mode);
}

function mountBody(root, appEl, mode) {
  if (mode === 'forgot') return mountForgot(root, appEl);
  mountLoginSignup(root, appEl, mode);
}

function mountLoginSignup(root, appEl, mode) {
  root.innerHTML = `
    <div class="segment" style="margin-bottom:var(--sp-5)">
      <button data-m="login" class="${mode === 'login' ? 'active' : ''}">Entrar</button>
      <button data-m="signup" class="${mode === 'signup' ? 'active' : ''}">Criar conta</button>
    </div>
    <form class="auth-form" novalidate>
      <div class="field">
        <label for="email">E-mail</label>
        <input class="input" id="email" name="email" type="email" inputmode="email" autocomplete="email" placeholder="voce@email.com" required>
      </div>
      <div class="field">
        <label for="password">Senha</label>
        <div class="input-group">
          <input class="input" id="password" name="password" type="password" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" placeholder="Sua senha" required minlength="6">
          <button type="button" class="input-action" data-toggle aria-label="Mostrar senha">${icon('eye')}</button>
        </div>
      </div>
      ${mode === 'login' ? '<button type="button" class="auth-link" data-forgot>Esqueci minha senha</button>' : '<span class="field-hint">Mínimo de 6 caracteres.</span>'}
      <button class="btn btn-primary btn-lg btn-block" type="submit" style="margin-top:var(--sp-2)">
        ${mode === 'signup' ? 'Criar conta' : 'Entrar'}
      </button>
    </form>
    <p class="auth-alt">
      ${mode === 'signup' ? 'Já tem conta?' : 'Ainda não tem conta?'}
      <button data-m="${mode === 'signup' ? 'login' : 'signup'}">${mode === 'signup' ? 'Entrar' : 'Criar agora'}</button>
    </p>`;

  $$('[data-m]', root).forEach((b) => b.addEventListener('click', () => mountLoginSignup(root, appEl, b.dataset.m)));
  $('[data-forgot]', root)?.addEventListener('click', () => renderAuthForm(appEl, 'forgot'));

  const pw = $('#password', root);
  $('[data-toggle]', root).addEventListener('click', (e) => {
    const show = pw.type === 'password';
    pw.type = show ? 'text' : 'password';
    e.currentTarget.innerHTML = icon(show ? 'eyeOff' : 'eye');
  });

  $('form', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#email', root).value.trim();
    const password = pw.value;
    if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Informe um e-mail válido.', 'error');
    if (password.length < 6) return toast('A senha precisa ter ao menos 6 caracteres.', 'error');

    const btn = $('[type="submit"]', root);
    setLoading(btn, true);
    try {
      if (mode === 'signup') {
        const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } });
        if (error) throw error;
        if (data.session) { await reload(); return; }
        setLoading(btn, false);
        toast('Conta criada! Confirme o e-mail que enviamos para entrar.', 'success');
        renderAuthForm(appEl, 'login');
      } else {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await reload();
        // se reload() não navegou (ex: timeout de contexto), remove o spinner do botão
        setLoading(btn, false);
      }
    } catch (err) {
      setLoading(btn, false);
      toast(authError(err), 'error');
    }
  });
}

function mountForgot(root, appEl) {
  root.innerHTML = `
    <form class="auth-form" novalidate>
      <p class="muted center" style="margin-bottom:var(--sp-2)">Enviaremos um link para você criar uma nova senha.</p>
      <div class="field">
        <label for="email">E-mail</label>
        <input class="input" id="email" name="email" type="email" inputmode="email" autocomplete="email" placeholder="voce@email.com" required>
      </div>
      <button class="btn btn-primary btn-lg btn-block" type="submit">Enviar link</button>
      <button type="button" class="btn btn-ghost btn-block" data-back>Voltar</button>
    </form>`;
  $('[data-back]', root).addEventListener('click', () => renderAuthForm(appEl, 'login'));
  $('form', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#email', root).value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Informe um e-mail válido.', 'error');
    const btn = $('[type="submit"]', root);
    setLoading(btn, true);
    try {
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) throw error;
      setLoading(btn, false);
      toast('Link enviado! Verifique seu e-mail.', 'success');
      renderAuthForm(appEl, 'login');
    } catch (err) {
      setLoading(btn, false);
      toast(authError(err), 'error');
    }
  });
}

// Tela de definição de nova senha (após clicar no link de recuperação).
export function renderRecovery(appEl, onDone) {
  appEl.innerHTML = `
    <div class="auth-screen">
      <div class="auth-wrap animate-in">
        <div class="auth-brand">
          <div class="pc-art" style="margin:0 auto var(--sp-4)">${icon('lock')}</div>
          <h1 class="display">Nova senha</h1>
          <p>Defina a senha de acesso da sua conta</p>
        </div>
        <form class="auth-form" novalidate>
          <div class="field">
            <label for="password">Nova senha</label>
            <input class="input" id="password" type="password" autocomplete="new-password" placeholder="Nova senha" minlength="6" required>
          </div>
          <button class="btn btn-primary btn-lg btn-block" type="submit">Salvar senha</button>
        </form>
      </div>
    </div>`;
  $('form', appEl).addEventListener('submit', async (e) => {
    e.preventDefault();
    const password = $('#password', appEl).value;
    if (password.length < 6) return toast('A senha precisa ter ao menos 6 caracteres.', 'error');
    const btn = $('[type="submit"]', appEl);
    setLoading(btn, true);
    try {
      const { error } = await sb.auth.updateUser({ password });
      if (error) throw error;
      toast('Senha atualizada!', 'success');
      onDone?.();
    } catch (err) {
      setLoading(btn, false);
      toast(authError(err), 'error');
    }
  });
}

function authError(err) {
  const m = (err?.message || '').toLowerCase();
  if (m.includes('invalid login')) return 'E-mail ou senha incorretos.';
  if (m.includes('already registered') || m.includes('already been registered')) return 'Este e-mail já tem uma conta.';
  if (m.includes('email not confirmed')) return 'Confirme seu e-mail antes de entrar.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Muitas tentativas. Aguarde um momento.';
  if (m.includes('network') || m.includes('fetch')) return 'Sem conexão. Verifique sua internet.';
  return err?.message || 'Algo deu errado. Tente novamente.';
}

export { ONBOARDED_KEY };
