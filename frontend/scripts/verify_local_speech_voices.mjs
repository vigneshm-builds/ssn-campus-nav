import assert from 'node:assert/strict'
import { readLocalSpeechVoices } from '../src/hooks/useLocalSpeechVoices.js'

const other = { lang: 'ta-IN', localService: true, default: true }
const english = { lang: 'en-GB', localService: true }
const englishDefault = { lang: 'en-US', localService: true, default: true }
const indianEnglish = { lang: 'en-IN', localService: true }
const indianEnglishDefault = { lang: 'EN_in', localService: true, default: true }
const remote = { lang: 'en-IN', localService: false, default: true }
const unknown = { lang: 'en-IN' }
const list = [other, english, indianEnglish, remote, englishDefault, indianEnglishDefault, unknown]
const voices = readLocalSpeechVoices({ getVoices: () => list })
const expected = [indianEnglishDefault, indianEnglish, englishDefault, english, other]

assert.equal(voices.length, expected.length)
for (const [index, voice] of expected.entries()) {
  assert.equal(voices[index], voice, 'Use the original local voice object in language preference order')
}
assert.equal(list[0], other, 'Keep the browser voice list in its original order')
assert.deepEqual(readLocalSpeechVoices({ getVoices: () => [remote, unknown] }), [])
assert.deepEqual(readLocalSpeechVoices({ getVoices: () => [] }), [])
assert.deepEqual(readLocalSpeechVoices({ speak() {}, cancel() {} }), [])
assert.deepEqual(readLocalSpeechVoices(undefined), [])
console.log('PASS: Indian English, English and other on-device voices in preference order, and no remote fallback.')
