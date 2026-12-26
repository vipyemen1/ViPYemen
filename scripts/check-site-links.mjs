#!/usr/bin/env node
import { readFileSync } from 'node:fs';
const root = process.cwd();
const theme = readFileSync(root + '/native/src/theme.ts', 'utf8');
const about = readFileSync(root + '/native/app/about.tsx', 'utf8');
const site = (theme.match(/SITE_URL = "([^"]+)"/) || [])[1];
const render = (theme.match(/RENDER_SITE_URL = "([^"]+)"/) || [])[1];
const second = (about.match(/الموقع الثاني: (https?:\/\/\S+)/) || [])[1];
const errors = [];
if (!site || !render) errors.push('missing SITE_URL or RENDER_SITE_URL');
if (site === render) errors.push('SITE_URL === RENDER_SITE_URL (must differ)');
if (render !== 'https://vipyemen.onrender.com') errors.push('RENDER_SITE_URL must be https://vipyemen.onrender.com');
if (second !== 'https://vipyemen.onrender.com') errors.push('about.tsx "الموقع الثاني" must be https://vipyemen.onrender.com');
if (errors.length) { console.error('SITE LINK FAILURES:'); errors.forEach(e => console.error(' - ' + e)); process.exit(1); }
console.log(`OK: SITE_URL=${site} != RENDER_SITE_URL=${render}; second site=${second}`);