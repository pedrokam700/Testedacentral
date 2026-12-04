import deniedKey from './firebase-deny.mjs';

const response = await fetch('/central-api-settings.json', {cache:'no-store'});
const config = await response.json().catch(() => null);
const project = config?.firebase?.projectId;
// The alternative needs an explicit isolated Firebase identity. Guard all
// service-specific coordinates as well as the project before initialization.
const productionProject = 'central-de-controle-88962';
const apiKey=config?.firebase?.apiKey;
const keyDigest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(apiKey || ''))),
  b=>b.toString(16).padStart(2,'0')).join('');
if (!apiKey || keyDigest===deniedKey || !project || project === productionProject ||
    config.firebase.authDomain !== project + '.firebaseapp.com' ||
    !config.firebase.appId || !config.adminEmail ||
    JSON.stringify(config).includes(productionProject)) {
  const label = document.querySelector('#authLoginStatus');
  if (label) label.textContent = 'Central API requer um projeto Firebase de teste configurado neste posto.';
  throw Error('Projeto Firebase experimental ausente ou inválido.');
}
export const firebaseConfig = config.firebase;
export const adminEmail = config.adminEmail;
export const bootstrapUid = config.bootstrapUid;
