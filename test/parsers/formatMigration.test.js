// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isOutdatedVersion, planFormatMigration } from '../../src/parsers/formatMigration.js';

describe('isOutdatedVersion', () => {
  it('absente ou < 1.1 : ancienne ; 1.1, 1.1.0, 1.2.0, 2.0 : à jour', () => {
    for (const v of [null, undefined, '', 'abc', '0.3.0', '1.0.0', '1', '1.0']) {
      assert.equal(isOutdatedVersion(v), true, String(v));
    }
    for (const v of ['1.1', '1.1.0', ' 1.1.0 ', '1.2.0', '2.0.0']) {
      assert.equal(isOutdatedVersion(v), false, v);
    }
  });
});

describe('planFormatMigration', () => {
  it('ancien fichier : #VERSION en tête, #AUDIO après #MP3 (gardé), dépréciés renommés, CRLF gardé', () => {
    const text = [
      '#TITLE:T',
      '#ARTIST:A',
      '#Mp3:A - T.mp3',
      '#ENCODING:CP1252',
      '#AUTHOR:moi',
      '#DUETSINGERP1:Lui',
      '#DUETSINGERP2:Elle',
      '#PREVIEW:12.5',
      '#RELATIVE:no',
      '#BPM:300',
      ': 0 4 0  Syl',
      '#pas un en-tête (corps)',
      'E',
    ].join('\r\n');
    const plan = planFormatMigration(text);
    assert.equal(plan.blocked, null);
    assert.equal(
      plan.text,
      [
        '#VERSION:1.1.0',
        '#TITLE:T',
        '#ARTIST:A',
        '#Mp3:A - T.mp3',
        '#AUDIO:A - T.mp3',
        '#CREATOR:moi',
        '#P1:Lui',
        '#P2:Elle',
        '#PREVIEWSTART:12.5',
        '#BPM:300',
        ': 0 4 0  Syl',
        '#pas un en-tête (corps)',
        'E',
      ].join('\r\n'),
    );
    assert.deepEqual(plan.changes, [
      { before: null, after: '#VERSION:1.1.0' },
      { before: null, after: '#AUDIO:A - T.mp3' },
      { before: '#ENCODING:CP1252', after: null },
      { before: '#AUTHOR:moi', after: '#CREATOR:moi' },
      { before: '#DUETSINGERP1:Lui', after: '#P1:Lui' },
      { before: '#DUETSINGERP2:Elle', after: '#P2:Elle' },
      { before: '#PREVIEW:12.5', after: '#PREVIEWSTART:12.5' },
      { before: '#RELATIVE:no', after: null },
    ]);
  });

  it('#VERSION:1.0.0 remplacée sur place ; #AUDIO existant et nouvel en-tête déjà présent', () => {
    const text =
      '#TITLE:T\n#VERSION:1.0.0\n#AUDIO:a.mp3\n#MP3:a.mp3\n#CREATOR:x\n#AUTHOR:y\n: 0 1 0 a\nE\n';
    const plan = planFormatMigration(text);
    assert.equal(
      plan.text,
      '#TITLE:T\n#VERSION:1.1.0\n#AUDIO:a.mp3\n#MP3:a.mp3\n#CREATOR:x\n: 0 1 0 a\nE\n',
    );
    assert.deepEqual(plan.changes, [
      { before: '#VERSION:1.0.0', after: '#VERSION:1.1.0' },
      { before: '#AUTHOR:y', after: null },
    ]);
  });

  it('déjà en 1.1.0 : rien à faire', () => {
    const text = '#VERSION:1.1.0\n#AUDIO:a.mp3\n: 0 1 0 a\nE';
    assert.deepEqual(planFormatMigration(text), { text, changes: [], blocked: null });
  });

  it('mode relatif : non converti', () => {
    const text = '#TITLE:T\n#RELATIVE:YES\n#MP3:a.mp3\n: 0 1 0 a\nE';
    assert.deepEqual(planFormatMigration(text), { text, changes: [], blocked: 'RELATIVE' });
  });
});
