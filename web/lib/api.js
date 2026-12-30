// Accès à l'API locale.
export class Unreachable extends Error {}

/** Fichier d'export, en Blob pour garder ses octets exacts. */
export async function apiFile(path) {
  const response = await fetch(`/api/${path}`).catch(() => { throw new Unreachable('Serveur injoignable'); });
  if (!response.ok) throw new Error((await response.json()).error);
  return { blob: await response.blob(), filename: response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] };
}

export async function api(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(`/api/${path}`, { method, headers: body && { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  } catch {
    throw new Unreachable('Serveur injoignable');
  }
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status });
  return data;
}
