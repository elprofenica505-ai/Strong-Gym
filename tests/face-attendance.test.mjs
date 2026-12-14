import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { isValidFaceDescriptor, FACE_ATTENDANCE_CONSENT_VERSION } from '../src/lib/face-attendance/config.ts';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('descriptor facial requiere exactamente 128 números finitos y acotados', () => {
  const valid = Array(128).fill(0.125);
  assert.equal(isValidFaceDescriptor(valid), true);
  assert.equal(isValidFaceDescriptor([...valid, 0]), false);
  assert.equal(isValidFaceDescriptor(valid.slice(1)), false);
  assert.equal(isValidFaceDescriptor(valid.map((x, i) => i === 5 ? Number.NaN : x)), false);
  assert.equal(isValidFaceDescriptor(valid.map((x, i) => i === 5 ? Infinity : x)), false);
  assert.equal(isValidFaceDescriptor(valid.map((x, i) => i === 5 ? 3 : x)), false);
});

test('consentimiento biométrico tiene versión propia, separado de salud', () => {
  assert.equal(FACE_ATTENDANCE_CONSENT_VERSION, 'face-attendance-draft-v1');
  const panel = read('src/components/face-attendance/face-consent-panel.tsx');
  assert.match(panel, /checked=\{checked\}/);
  assert.match(panel, /Retirar consentimiento y borrar plantilla/);
  assert.match(panel, /Manual attendance remains available|La asistencia manual sigue disponible/);
});

test('piloto bloqueado por flag de servidor y segunda bandera SQL apagada por defecto', () => {
  const feature = read('src/lib/face-attendance/feature.ts');
  const route = read('src/app/api/face-attendance/route.ts');
  const migration = read('supabase/migrations/00115_face_attendance_opt_in_draft.sql');
  assert.match(feature, /process\.env\.FACE_ATTENDANCE_ENABLED === "true"/);
  assert.match(route, /if \(!FACE_ATTENDANCE_ENABLED && action\.action !== "revoke-consent"\) return unavailable\(\)/);
  assert.match(migration, /values \('face_attendance', false\)/);
  assert.match(migration, /raise exception 'FEATURE_DISABLED'/);
  assert.match(migration, /revoke all on public\.client_face_consent_events, public\.client_face_templates from public, anon, authenticated/);
  assert.match(migration, /grant execute on function public\.client_face_check_in\(real\[\]\) to authenticated/);
});

test('se sirven modelos de detección y reconocimiento localmente, con licencia', () => {
  const files = [
    'public/models/tiny_face_detector_model-weights_manifest.json',
    'public/models/tiny_face_detector_model-shard1',
    'public/models/face_landmark_68_tiny_model-weights_manifest.json',
    'public/models/face_landmark_68_tiny_model-shard1',
    'public/models/face_recognition_model-weights_manifest.json',
    'public/models/face_recognition_model-shard1',
    'public/models/face_recognition_model-shard2',
    'public/models/LICENSE.face-api',
  ];
  for (const path of files) assert.equal(existsSync(new URL(`../${path}`, import.meta.url)), true, `${path} debe existir`);
  const camera = read('src/components/face-attendance/face-camera-capture.tsx');
  assert.match(camera, /loadFromUri\("\/models"\)/);
  assert.match(camera, /detectAllFaces/);
  assert.match(camera, /detections\.length !== 1/);
});
