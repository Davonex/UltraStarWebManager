// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  defaultWarningSettings,
  filterWarnings,
  WARNING_SETTING_KEYS,
  warningSettingKey,
} from '../../src/parsers/warningSettings.js';

describe('warningSettings', () => {
  it('type réglable : en-tête précisé, nommage regroupé, sinon le code', () => {
    assert.equal(
      warningSettingKey({ code: 'MISSING_HEADER', params: { header: 'YEAR' } }),
      'MISSING_HEADER:YEAR',
    );
    assert.equal(warningSettingKey({ code: 'NAMING_COVER' }), 'NAMING');
    assert.equal(warningSettingKey({ code: 'NO_NOTES' }), 'NO_NOTES');
  });

  it('par défaut tout est détecté sauf FORMAT_OUTDATED ; un type désactivé est retiré, un type inconnu reste', () => {
    const defaults = defaultWarningSettings();
    assert.equal(Object.keys(defaults).length, WARNING_SETTING_KEYS.length);
    assert.deepEqual(
      Object.keys(defaults).filter((key) => !defaults[key]),
      ['FORMAT_OUTDATED'],
    );
    const warnings = [
      { code: 'MISSING_HEADER', params: { header: 'YEAR' } },
      { code: 'MISSING_HEADER', params: { header: 'LANGUAGE' } },
      { code: 'NAMING_TXT' },
      { code: 'NOUVEAU' },
    ];
    const settings = { ...defaults, 'MISSING_HEADER:YEAR': false, NAMING: false };
    assert.deepEqual(filterWarnings(warnings, settings).map(warningSettingKey), [
      'MISSING_HEADER:LANGUAGE',
      'NOUVEAU',
    ]);
  });
});
