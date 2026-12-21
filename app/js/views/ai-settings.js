/*
 * ai-settings.js — Settings → AI (manager only, milestone 8). Everything
 * here is optional: the app works fully with AI off.
 *
 *  - The API key: pasted here, sent once to the server and kept only in
 *    Script Properties. It is never shown again, never stored on this device
 *    and never written to the Sheet. "Remove key" deletes it (and turns AI off).
 *  - The master switch, the service (Google Gemini, or the paid Claude API),
 *    the model name, the tier (free or paid: the paid tier sends a little
 *    more text and allows the AI 1:1 summary), the daily limit, and the
 *    "Words to hide" list (client or product names AI must never see).
 *  - One switch per feature.
 *  - Calls today, and the last problem (if any).
 * The server checks every value again.
 */
import * as api from '../api.js';
import { h, mount, card, empty, toast, chips, field, confirmDialog } from '../ui.js';

export function renderAiSettings(body) {
  let data = null;

  const load = async () => {
    try {
      await api.flush();
      data = await api.read('mgrAiSettings');
      draw();
    } catch (e) {
      mount(body, card(null, empty('Couldn\'t load the AI settings', e.message)));
    }
  };

  function draw() {
    const provider = data.providers.find((p) => p.key === data.provider) || data.providers[0];
    mount(body, keyCard(provider), switchesCard(), usageCard());
  }

  // ---- The API key ----
  function keyCard(provider) {
    const input = h('input', { class: 'input', type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: provider.has_key ? 'A key is saved. Paste a new one to replace it.' : 'Paste the key here' });
    const err = h('p', { class: 'form-error', role: 'alert' });
    const saveBtn = h('button', { type: 'button', class: 'btn btn-primary btn-small' }, 'Save key');
    saveBtn.addEventListener('click', async () => {
      err.textContent = '';
      if (!input.value.trim()) { err.textContent = 'Please paste the key first.'; return; }
      saveBtn.disabled = true;
      try {
        data = await api.send('mgrAiKey', { provider: provider.key, key: input.value.trim() });
        input.value = '';
        draw();
        toast('Key saved. It is kept only on the server.');
      } catch (e) { err.textContent = e.message; }
      saveBtn.disabled = false;
    });
    const remove = provider.has_key ? h('button', { type: 'button', class: 'btn btn-ghost btn-small' }, 'Remove key') : null;
    if (remove) remove.addEventListener('click', async () => {
      if (!await confirmDialog('Remove the key?', `AI features using ${provider.label} stop until a key is added again.`, 'Remove', true)) return;
      try { data = await api.send('mgrAiKey', { provider: provider.key, key: '' }); draw(); toast('Key removed.'); }
      catch (e) { toast(e.message, 'error'); }
    });
    return card(`API key: ${provider.label}`,
      h('p', null, h('span', { class: 'pill' + (provider.has_key ? ' pill-accent' : ' pill-muted') }, provider.has_key ? 'Key saved' : 'No key yet')),
      h('p', { class: 'small muted' }, provider.key === 'gemini'
        ? 'Get a free key at aistudio.google.com (Get API key). On the free tier Google may use what is sent to improve its products; names are always replaced first.'
        : 'Get a key at platform.claude.com (paid). Names are always replaced before anything is sent.'),
      h('div', { class: 'inline-form' }, field('Key', input), saveBtn, remove), err);
  }

  // ---- Switches ----
  function switchesCard() {
    const onOff = (value, label) => chips({ label, value: value ? 'on' : 'off', options: [{ key: 'on', label: 'On' }, { key: 'off', label: 'Off' }] });
    const master = onOff(data.enabled, 'AI');
    const provider = chips({ label: 'Service', value: data.provider, options: data.providers.map((p) => ({ key: p.key, label: p.label })),
      onChange: (v) => { const p = data.providers.find((x) => x.key === v); if (p) model.value = p.default_model; } });
    const model = h('input', { class: 'input', type: 'text', maxlength: '60', value: data.model, spellcheck: 'false' });
    const tier = chips({ label: 'Tier', value: data.tier, options: [{ key: 'free', label: 'Free' }, { key: 'paid', label: 'Paid' }] });
    const cap = h('input', { class: 'input input-num', type: 'number', min: '0', max: '1000', step: '1', inputmode: 'numeric', value: String(data.cap) });
    const words = h('textarea', { class: 'input', rows: '3', maxlength: '4000', placeholder: 'One per line, for example a client\'s product name' });
    words.value = data.words_to_hide || '';
    const feats = {};
    const featRows = data.features.map((f) => {
      feats[f.key] = onOff(f.on, f.label);
      return h('div', { class: 'rule-row' }, feats[f.key].el,
        h('p', { class: 'field-hint' }, `For ${f.who.toLowerCase()}. ${f.hint}`));
    });
    const err = h('p', { class: 'form-error', role: 'alert' });
    const saveBtn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Save AI settings');
    saveBtn.addEventListener('click', async () => {
      err.textContent = '';
      const features = {};
      Object.keys(feats).forEach((k) => { features[k] = feats[k].get() === 'on'; });
      saveBtn.disabled = true;
      try {
        data = await api.send('mgrSaveAi', { enabled: master.get() === 'on', provider: provider.get(), model: model.value.trim(), tier: tier.get(),
          cap: Number(cap.value), words_to_hide: words.value, features });
        draw();
        toast(data.enabled ? 'Saved. AI suggestions start with the next background run (within 15 minutes).' : 'Saved. AI is off.');
      } catch (e) { err.textContent = e.message; }
      saveBtn.disabled = false;
    });
    return card('AI features',
      h('p', { class: 'small muted' }, 'AI only drafts and suggests. It never sets scores, ratings, reviews, targets or task status. Everything it writes is labelled "AI suggestion" and can be dismissed.'),
      master.el, h('p', { class: 'field-hint' }, 'Off turns every AI feature off at once.'),
      provider.el,
      field('Model', model, 'Leave as it is unless you want a different model.'),
      tier.el, h('p', { class: 'field-hint' }, 'Paid sends task outcomes and learnings too (anonymised) and allows the AI 1:1 summary.'),
      field('Daily limit', cap, 'The most AI calls a day. Default 100.'),
      field('Words to hide', words, 'People, projects and clients are always hidden. Add any other names AI must never see.'),
      h('p', { class: 'sub-title' }, 'Features'),
      h('div', { class: 'rules-grid' }, featRows),
      err, h('div', { class: 'row-actions' }, saveBtn));
  }

  function usageCard() {
    const p = data.last_problem;
    const what = { failed: 'a call failed', capped: 'the daily limit was reached', blocked: 'a call was stopped because a private name was still in the text' };
    return card('Usage',
      h('p', null, `AI calls today: ${data.calls_today} of ${data.cap}.`),
      p ? h('p', { class: 'small muted' }, `Last problem: ${what[p.status] || p.status} (${p.feature.replace(/_/g, ' ')}, ${String(p.at).slice(0, 16).replace('T', ' ')}).`) : null,
      h('p', { class: 'small muted' }, 'The log keeps only the feature, a person code, the service and the size of what was sent. Never the text.'));
  }

  mount(body, card(null, h('p', { class: 'muted' }, 'Loading…')));
  load();
}
