'use strict';

const byId = id => document.getElementById(id);
const categories = [
  { input: byId('symbols'), characters: '!@#$%^&*()_+-=[]{}|;:,.<>?' },
  { input: byId('numbers'), characters: '0123456789' },
  { input: byId('uppercase'), characters: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
  { input: byId('lowercase'), characters: 'abcdefghijklmnopqrstuvwxyz' },
];
const ambiguous = /[O0oIl1i|]/g;
const lengthInput = byId('length');
const passwordButton = byId('password');
const passwordText = byId('password-text');
const copyButton = byId('copy');
const copyIcon = byId('copy-icon');
const clipboardPath = copyIcon.getAttribute('d');
const regenerateButton = byId('regenerate');
const strength = byId('strength');
const segments = [...strength.querySelectorAll('.segment')];
const levels = ['very weak', 'weak', 'fair', 'strong', 'very strong'];
let password = '';
let copyTimer;
let copyAttempt = 0;

const randomBytes = new Uint8Array(128);
let randomOffset = randomBytes.length;

function randomIndex(size) {
  // Reject the tail so every index has exactly the same number of byte values.
  const limit = 256 - (256 % size);
  let byte;
  do {
    if (randomOffset === randomBytes.length) {
      globalThis.crypto.getRandomValues(randomBytes);
      randomOffset = 0;
    }
    byte = randomBytes[randomOffset++];
  } while (byte >= limit);
  return byte % size;
}

function makePassword(length, pools, pool) {
  // Reject whole candidates missing a category to keep all valid passwords equally likely.
  let candidate;
  do {
    candidate = Array.from({ length }, () => pool[randomIndex(pool.length)]).join('');
  } while (!pools.every(group => [...candidate].some(character => group.includes(character))));
  return candidate;
}

function estimateEntropy(value, poolSize) {
  // Start with length × log₂ of the filtered pool. Discount adjacent repeats
  // and runs of three or more consecutive digits or letters. Allow for
  // ordinary character reuse in longer passwords before scoring excess repeats.
  const bitsPerCharacter = Math.log2(poolSize);
  const repeatAllowance = Math.ceil(value.length / poolSize) + 1;
  const occurrences = new Map([[value[0], 1]]);
  let penalty = 0;
  let direction = 0;
  let runLength = 1;
  for (let index = 1; index < value.length; index++) {
    const previous = value[index - 1];
    const current = value[index];
    const count = (occurrences.get(current) ?? 0) + 1;
    occurrences.set(current, count);
    if (previous === current) penalty += bitsPerCharacter;
    else if (count > repeatAllowance) penalty += bitsPerCharacter / 2;
    const delta = current.toLowerCase().charCodeAt(0) - previous.toLowerCase().charCodeAt(0);
    const sameAlphabet = /[a-z]{2}|\d{2}/i.test(previous + current);
    const step = sameAlphabet && Math.abs(delta) === 1 ? delta : 0;
    runLength = step === 0 ? 1 : step === direction ? runLength + 1 : 2;
    if (runLength >= 3) penalty += bitsPerCharacter;
    direction = step;
  }
  return Math.max(0, value.length * bitsPerCharacter - penalty);
}

function renderStrength(bits) {
  const level = [28, 45, 65, 85].filter(threshold => bits >= threshold).length;
  strength.dataset.level = level + 1;
  byId('strength-label').textContent = `${levels[level]} strength`;
  byId('entropy').textContent = `~${Math.round(bits)} bits`;
  segments.forEach((segment, index) => segment.classList.toggle('filled', index <= level));
}

function clearCopyFeedback() {
  clearTimeout(copyTimer);
  copyButton.classList.remove('copied');
  copyButton.setAttribute('aria-label', 'copy password');
  copyIcon.setAttribute('d', clipboardPath);
  byId('copy-label').textContent = 'copy';
  byId('toast').textContent = '';
}

function generate() {
  const length = lengthInput.valueAsNumber;
  const progress = (length - Number(lengthInput.min)) / (Number(lengthInput.max) - Number(lengthInput.min));
  lengthInput.closest('.range').style.setProperty('--progress', `${progress * 100}%`);
  lengthInput.setAttribute('aria-valuetext', `${length} characters`);
  byId('length-value').value = length;
  copyAttempt++;
  clearCopyFeedback();

  if (!globalThis.crypto?.getRandomValues) {
    passwordText.textContent = 'secure randomness is unavailable in this browser.';
    passwordButton.disabled = copyButton.disabled = regenerateButton.disabled = true;
    return;
  }

  const pools = categories.filter(({ input }) => input.checked).map(({ characters }) =>
    byId('ambiguous').checked ? characters.replace(ambiguous, '') : characters
  );
  const pool = pools.join('');
  password = makePassword(length, pools, pool);
  passwordText.textContent = password;
  passwordButton.classList.remove('pop');
  void passwordButton.offsetWidth;
  passwordButton.classList.add('pop');
  renderStrength(estimateEntropy(password, pool.length));
}

function legacyCopy(value) {
  const focused = document.activeElement;
  const field = document.createElement('textarea');
  field.value = value;
  field.readOnly = true;
  field.className = 'sr-only';
  field.style.position = 'fixed';
  document.body.append(field);
  try {
    field.select();
    field.setSelectionRange(0, value.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    focused?.focus({ preventScroll: true });
  }
}

async function copyPassword() {
  if (!password) return;
  const attempt = ++copyAttempt;
  const value = password;
  clearTimeout(copyTimer);
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      copied = true;
    }
  } catch {
    // Clipboard permissions can be unavailable when the file is opened locally.
  }

  if (attempt !== copyAttempt) return;
  if (!copied) copied = legacyCopy(value);
  clearCopyFeedback();
  if (copied) {
    copyButton.classList.add('copied');
    copyButton.setAttribute('aria-label', 'copied password');
    copyIcon.setAttribute('d', 'm5 12 4 4L19 6');
    byId('copy-label').textContent = 'copied!';
  }
  byId('toast').textContent = copied ? 'copied to clipboard' : 'clipboard unavailable';
  copyTimer = setTimeout(clearCopyFeedback, 1750);
}

for (const { input } of categories) {
  input.addEventListener('change', () => {
    const status = byId('option-status');
    status.textContent = '';
    if (!categories.some(category => category.input.checked)) {
      input.checked = true;
      status.textContent = 'keep at least one character type selected.';
      return;
    }
    generate();
  });
}
byId('ambiguous').addEventListener('change', generate);
lengthInput.addEventListener('input', generate);
regenerateButton.addEventListener('click', generate);
copyButton.addEventListener('click', copyPassword);
passwordButton.addEventListener('click', copyPassword);
generate();
