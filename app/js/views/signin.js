/*
 * signin.js — Sign in with a 6-digit code.
 *
 * Step 1: enter the work email, and a code is emailed.
 * Step 2: enter the code. "I already have a code" skips step 1 (for a
 * one-time code from the manager).
 */
import * as api from '../api.js';
import { store } from '../store.js';
import { h, mount, field, busy } from '../ui.js';

function deviceLabel() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad/.test(ua)) return 'iPhone or iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Mac/.test(ua)) return 'Mac';
  return 'Browser';
}

export function renderSignIn(root, app, startWithCode = false) {
  let email = store.get('signinEmail', '');
  const errorBox = h('p', { class: 'form-error', role: 'alert' });
  const setError = (msg) => { errorBox.textContent = msg || ''; };

  function emailStep() {
    const input = h('input', { type: 'email', class: 'input', autocomplete: 'email', inputmode: 'email', required: true, value: email, placeholder: 'name@webnova.tech' });
    const submit = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Send me a code');
    const form = h('form', { class: 'stack', novalidate: true },
      field('Work email', input),
      errorBox,
      submit,
      h('button', { type: 'button', class: 'btn btn-link', onclick: () => { email = input.value.trim(); store.set('signinEmail', email); setError(''); codeStep(); } }, 'I already have a code'));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      setError('');
      email = input.value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setError('Please enter your work email address.'); input.focus(); return; }
      store.set('signinEmail', email);
      await busy(submit, async () => {
        submit.textContent = 'Sending…';
        try {
          await api.send('requestCode', { email });
          codeStep(true);
        } catch (err) {
          setError(err.message);
        }
      });
    });
    show(form, 'Sign in', 'We\'ll email you a 6-digit code.');
    input.focus();
  }

  function codeStep(justSent = false) {
    const emailInput = h('input', { type: 'email', class: 'input', autocomplete: 'email', value: email, required: true });
    const codeInput = h('input', { type: 'text', class: 'input input-code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', pattern: '[0-9]*', required: true, 'aria-describedby': 'code-hint' });
    const submit = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Sign in');
    const form = h('form', { class: 'stack', novalidate: true },
      justSent ? h('p', { class: 'notice' }, `We sent a code to ${email}. It expires in 10 minutes.`) : field('Work email', emailInput),
      field('6-digit code', codeInput),
      h('p', { class: 'field-hint', id: 'code-hint' }, 'No email? Check your spam folder, or ask your manager for a one-time code.'),
      errorBox,
      submit,
      h('button', { type: 'button', class: 'btn btn-link', onclick: () => { setError(''); emailStep(); } }, 'Use a different email or send a new code'));
    codeInput.addEventListener('input', () => { codeInput.value = codeInput.value.replace(/\D/g, '').slice(0, 6); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      setError('');
      if (!justSent) email = emailInput.value.trim().toLowerCase();
      const code = codeInput.value.trim();
      if (code.length !== 6) { setError('Enter the 6-digit code from the email.'); codeInput.focus(); return; }
      store.set('signinEmail', email);
      await busy(submit, async () => {
        submit.textContent = 'Signing in…';
        try {
          const d = await api.send('verifyCode', { email, code, device: deviceLabel() });
          if (!d || !d.token) throw new Error('Please try signing in again.');
          store.del('signinEmail');
          app.signedIn(d.token, d.me, d.options);
        } catch (err) {
          setError(err.message);
        }
      });
    });
    show(form, justSent ? 'Check your email' : 'Enter your code', null);
    (justSent ? codeInput : emailInput).focus();
  }

  function show(form, title, subtitle) {
    mount(root, h('div', { class: 'auth' },
      h('div', { class: 'auth-card' },
        h('div', { class: 'auth-brand' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }), h('span', null, 'Web Nova')),
        h('h1', { class: 'auth-title' }, title),
        subtitle ? h('p', { class: 'muted' }, subtitle) : null,
        form),
      h('p', { class: 'auth-foot muted' }, 'On iPhone, after adding Web Nova to your home screen, open it from there and sign in again.')));
  }

  if (startWithCode) codeStep(); else emailStep();
}
