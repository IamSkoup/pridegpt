import test from 'node:test';
import assert from 'node:assert/strict';
import {validateRelease} from '../server/release.js';
const env={NODE_ENV:'production',APP_URL:'https://pride.example',KILO_API_KEY:'unit-test-value',FIREBASE_PROJECT_ID:'unit-test-project'};
test('production refuses local model substitution',()=>assert.throws(()=>validateRelease({...env,LOCAL_SERVAL:'true'})));
test('anonymous free gateway requires no billing credential',()=>assert.doesNotThrow(()=>validateRelease({...env,KILO_API_KEY:''})));
test('production refuses foreign gateway destinations',()=>assert.throws(()=>validateRelease({...env,KILO_BASE_URL:'https://example.com'})));
test('production requires HTTPS',()=>assert.throws(()=>validateRelease({...env,APP_URL:'http://localhost'})));
test('local development remains available',()=>assert.doesNotThrow(()=>validateRelease({LOCAL_SERVAL:'true'})));
