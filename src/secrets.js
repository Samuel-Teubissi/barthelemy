// Masquage des secrets repérés dans un texte. Volontairement large : mieux vaut masquer
// un mot de trop dans un export que laisser passer une clé.
const DOTS = '••••••••';

/** Chaque motif : ce qui précède le secret (gardé, groupe `keep`), puis le secret. */
const PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]+/g, // JWT
  /\b(?:sk|pk|rk)[-_](?:[A-Za-z]+[-_])*[A-Za-z0-9_-]{16,}/g, // Anthropic, OpenAI, Stripe
  /\b(?:gh[pousr]_\w{20,}|github_pat_\w{20,}|glpat-[\w-]{16,}|npm_\w{20,}|hf_\w{20,}|xox[a-z]-[\w-]{10,}|whsec_\w{16,}|vc[a-z]_\w{20,})/g,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
  /\bAIza[\w-]{30,}/g,
  /(?<keep>\bBearer\s+)[\w.~+/=-]{12,}/gi,
  /(?<keep>\b[a-z][a-z\d+.-]*:\/\/[^\s:/@]*:)[^\s/@]+(?=@)/gi, // protocole://utilisateur:motdepasse@hôte
  // CLE_API=…, "password": "…", mot de passe : …
  /(?<keep>\b[\w-]*(?:passwords?|passwd|pwd|secrets?|tokens?|api[_-]?keys?|access[_-]?keys?|private[_-]?keys?|client[_-]?secret|credentials?)["'`]?\s*[:=]\s*["'`]?)[^\s"'`,;]{6,}/gi,
  /(?<keep>\b(?:mots? de passe|cl[ée] api|jeton)\s*(?::|=|est)\s*["'`«]?\s*)[^\s"'`,;»]{6,}/gi,
];

export const maskSecrets = (text) => PATTERNS.reduce((out, pattern) => out.replace(pattern, (...found) => (found.at(-1)?.keep ?? '') + DOTS), text);
