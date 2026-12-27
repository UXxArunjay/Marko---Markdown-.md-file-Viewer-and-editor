/* Hindi (Devanagari) -> IPA, rule based, with schwa deletion.
 * Kokoro's built-in English phonemizer cannot read Hindi, so Marko converts it itself. */
const HI_C = { 'क': 'k', 'ख': 'kʰ', 'ग': 'ɡ', 'घ': 'ɡʰ', 'ङ': 'ŋ', 'च': 'ʧ', 'छ': 'ʧʰ', 'ज': 'ʤ', 'झ': 'ʤʰ', 'ञ': 'ɲ', 'ट': 'ʈ', 'ठ': 'ʈʰ', 'ड': 'ɖ', 'ढ': 'ɖʰ', 'ण': 'ɳ', 'त': 't', 'थ': 'tʰ', 'द': 'd', 'ध': 'dʰ', 'न': 'n', 'प': 'p', 'फ': 'pʰ', 'ब': 'b', 'भ': 'bʰ', 'म': 'm', 'य': 'j', 'र': 'ɾ', 'ल': 'l', 'व': 'ʋ', 'श': 'ʃ', 'ष': 'ʃ', 'स': 's', 'ह': 'h' };
const HI_NUKTA = { 'क': 'q', 'ख': 'x', 'ग': 'ɣ', 'ज': 'z', 'ड': 'ɽ', 'ढ': 'ɽʰ', 'फ': 'f' };
const HI_V = { 'अ': 'ə', 'आ': 'ɑː', 'इ': 'ɪ', 'ई': 'iː', 'उ': 'ʊ', 'ऊ': 'uː', 'ऋ': 'ɾɪ', 'ए': 'eː', 'ऐ': 'ɛː', 'ओ': 'oː', 'औ': 'ɔː', 'ऑ': 'ɔ' };
const HI_M = { 'ा': 'ɑː', 'ि': 'ɪ', 'ी': 'iː', 'ु': 'ʊ', 'ू': 'uː', 'े': 'eː', 'ै': 'ɛː', 'ो': 'oː', 'ौ': 'ɔː', 'ृ': 'ɾɪ', 'ॉ': 'ɔ' };

export function hindiWord(w) {
  const units = [];
  const chars = Array.from(w);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (HI_V[ch]) { units.push({ c: '', v: HI_V[ch], fixed: true }); continue; }
    if (HI_C[ch]) {
      let c = HI_C[ch];
      if (chars[i + 1] === '़') { c = HI_NUKTA[ch] || c; i++; }
      const u = { c, v: 'ə', fixed: false };
      const n = chars[i + 1];
      if (n === '्') { u.v = ''; u.fixed = true; i++; }
      else if (HI_M[n]) { u.v = HI_M[n]; u.fixed = true; i++; }
      units.push(u);
      continue;
    }
    const last = units[units.length - 1];
    if ((ch === 'ं' || ch === 'ँ') && last) { last.nasal = true; continue; }
    if (ch === 'ः' && last) { last.tail = 'h'; continue; }
    if (HI_M[ch] && last) { last.v = HI_M[ch]; last.fixed = true; }
  }
  // schwa deletion: the final schwa, then a medial schwa when the next syllable keeps its vowel
  const n = units.length;
  if (n > 1 && !units[n - 1].fixed) units[n - 1].v = '';
  for (let i = n - 2; i > 0; i--) {
    const u = units[i];
    if (!u.fixed && u.v && units[i - 1].v && units[i + 1].v) u.v = '';
  }
  return units.map((u) => u.c + u.v + (u.nasal ? (u.v ? '̃' : 'n') : '') + (u.tail || '')).join('');
}

export async function hindiToIPA(text) {
  const { phonemize } = await import('phonemizer');
  const parts = text.replace(/।/g, '.').match(/[\u0900-\u097F]+|[A-Za-z][A-Za-z'’-]*|[^\u0900-\u097FA-Za-z]+/g) || [];
  const out = [];
  for (const part of parts) {
    if (/^[\u0900-\u097F]/.test(part)) out.push(hindiWord(part));
    else if (/^[A-Za-z]/.test(part)) out.push((await phonemize(part, 'en-us')).join(' '));
    else out.push(part.replace(/[0-9]+/g, ' ').replace(/\s+/g, ' '));
  }
  return out.join('').replace(/\s+/g, ' ').trim();
}
