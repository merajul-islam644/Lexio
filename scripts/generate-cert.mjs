/**
 * Generates the local dev TLS certificate for the app's real project domain
 * (the same flow `blocks new web` scaffolds as `npm run cert`). Pure Node —
 * no OpenSSL. Writes .cert/dev-key.pem and .cert/dev-cert.pem; the domain
 * comes from --<domain> argument, VITE_BLOCKS_DEV_HOST in .env, or
 * process.env, in that order.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import selfsigned from 'selfsigned';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function devHostFromEnvFile() {
  const envPath = path.join(projectRoot, '.env');
  if (!existsSync(envPath)) return null;
  const line = readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .find((l) => l.startsWith('VITE_BLOCKS_DEV_HOST='));
  return line ? line.slice('VITE_BLOCKS_DEV_HOST='.length).trim() : null;
}

const host =
  process.argv[2] ||
  process.env.VITE_BLOCKS_DEV_HOST ||
  devHostFromEnvFile();

if (!host) {
  console.error('No domain given. Pass one explicitly: npm run cert -- dbqvyc.slsblx.com');
  process.exit(1);
}

const pems = await selfsigned.generate(
  [{ name: 'commonName', value: host }],
  {
    name: host,
    keySize: 2048,
    days: 825,
    extensions: [
      { name: 'basicConstraints', cA: false },
      {
        name: 'subjectAltName',
        altNames: [
          { type: 2, value: host },
          { type: 2, value: 'localhost' },
          { type: 7, ip: '127.0.0.1' },
        ],
      },
    ],
  },
);

if (!pems?.private || !pems?.cert) {
  console.error('Certificate generation returned an unexpected shape:', Object.keys(pems ?? {}));
  process.exit(1);
}

const certDir = path.join(projectRoot, '.cert');
mkdirSync(certDir, { recursive: true });
writeFileSync(path.join(certDir, 'dev-key.pem'), pems.private);
writeFileSync(path.join(certDir, 'dev-cert.pem'), pems.cert);

console.log(`Dev certificate written for ${host}`);
console.log(`  .cert/dev-key.pem  .cert/dev-cert.pem`);
console.log('Trust it (elevated prompt, then restart the browser):');
console.log('  certutil -addstore -f Root .cert\\dev-cert.pem');
