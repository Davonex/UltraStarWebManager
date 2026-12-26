// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BACKUP_FILE_KINDS,
  isRenameJournal,
  parseBackupPath,
  selectBackups,
} from '../../src/parsers/backupFiles.js';

const STAMP = '2026-11-21T10-30-00-123Z';
const DATE = Date.parse('2026-11-21T10:30:00.123Z');
const DAY = 86_400_000;

describe('parseBackupPath', () => {
  it('reconnaît chaque type de sauvegarde de l’outil', () => {
    const cases = /** @type {const} */ ([
      [`A - B/a.${STAMP}.txt`, 'txt', 'A - B/a.txt'],
      [`Pop/A - B/v1.2.${STAMP}.MP3`, 'audio', 'Pop/A - B/v1.2.MP3'],
      [`A - B/clip.${STAMP}.avi`, 'video', 'A - B/clip.avi'],
      [`A - B/clip.${STAMP}.mp4`, 'video', 'A - B/clip.mp4'],
      [`A - B/a [CO].${STAMP}.jpg`, 'image', 'A - B/a [CO].jpg'],
      [`racine.${STAMP}.txt`, 'txt', 'racine.txt'],
      [`_playlists/fête.${STAMP}.upl`, 'playlists', 'fête.upl'],
    ]);
    for (const [path, kind, original] of cases) {
      assert.deepEqual(parseBackupPath(path), { path, kind, original, date: DATE }, path);
    }
  });

  it('un dossier supprimé est un seul élément, quel que soit le fichier dedans', () => {
    const unit = {
      path: `deleted/Pop/A - B.${STAMP}`,
      kind: 'deleted',
      original: 'Pop/A - B',
      date: DATE,
    };
    assert.deepEqual(parseBackupPath(unit.path), unit);
    assert.deepEqual(parseBackupPath(`${unit.path}/a.mp3`), unit);
    assert.deepEqual(parseBackupPath(`${unit.path}/sous/a.${STAMP}.txt`), unit);
  });

  it('ne reconnaît aucun autre fichier', () => {
    for (const path of [
      'capture.png',
      'A - B/a.txt',
      `A - B/a.${STAMP}`,
      `A - B/a.${STAMP}.zip`,
      `A - B/a.${STAMP}.upl`,
      `A - B/a.${STAMP}.txt.bak`,
      `A - B/.${STAMP}.txt`,
      'A - B/a.2026-13-45T10-30-00-123Z.txt',
      'deleted/A - B/a.txt',
      `renames/${STAMP}-0a1b2c3d.json`,
      '',
    ]) {
      assert.equal(parseBackupPath(path), null, path);
    }
  });

  it('reconnaît les journaux de renommage (à conserver)', () => {
    assert.equal(isRenameJournal(`renames/${STAMP}-0a1b2c3d.json`), true);
    assert.equal(isRenameJournal('renames/notes.json'), false);
    assert.equal(isRenameJournal(`A/${STAMP}-0a1b2c3d.json`), false);
  });
});

describe('selectBackups', () => {
  const NOW = Date.parse('2026-12-24T12:00:00Z');
  /**
   * @param {string} original
   * @param {number} ageDays
   * @param {object} [more]
   */
  const backup = (original, ageDays, more = {}) => ({
    path: `${original}@${ageDays}`,
    kind: /** @type {import('../../src/parsers/backupFiles.js').BackupKind} */ ('txt'),
    original,
    date: NOW - ageDays * DAY,
    size: 10,
    isLastCopy: false,
    ...more,
  });
  const RULES = {
    minAgeDays: 30,
    keepVersions: 3,
    kinds: [...BACKUP_FILE_KINDS],
    includeLastCopies: false,
  };
  /** @param {ReturnType<typeof backup>[]} items @param {Partial<typeof RULES>} [rules] */
  const select = (items, rules = {}) => {
    const { items: selected, kept } = selectBackups(items, { ...RULES, ...rules }, NOW);
    return { paths: selected.map((b) => b.path), kept };
  };

  it('garde les dernières versions de chaque fichier, efface les plus anciennes', () => {
    const items = [100, 90, 80, 70, 60].map((age) => backup('a.txt', age));
    const { paths, kept } = select([...items, backup('b.txt', 100)]);
    assert.deepEqual(paths, ['a.txt@100', 'a.txt@90']);
    assert.deepEqual(kept.versions, { count: 4, size: 40 });
  });

  it('garde ce qui est récent, même au-delà du nombre de versions', () => {
    const { paths, kept } = select(
      [40, 5, 4, 3, 2].map((age) => backup('a.txt', age)),
      { keepVersions: 1 },
    );
    assert.deepEqual(paths, ['a.txt@40']);
    assert.deepEqual(kept.recent, { count: 4, size: 40 });
  });

  it('ne tient pas compte de la casse du nom pour compter les versions', () => {
    const items = [backup('A/x.txt', 50), backup('a/X.TXT', 40)];
    assert.deepEqual(select(items, { keepVersions: 1 }).paths, ['A/x.txt@50']);
  });

  it('exclut les seules copies restantes, sauf demande', () => {
    const items = [backup('a.txt', 50, { isLastCopy: true }), backup('a.txt', 60)];
    const refused = select(items, { keepVersions: 0 });
    assert.deepEqual(refused.paths, ['a.txt@60']);
    assert.deepEqual(refused.kept.lastCopies, { count: 1, size: 10 });
    assert.equal(select(items, { keepVersions: 0, includeLastCopies: true }).paths.length, 2);
  });

  it('se limite aux types cochés, et ne compte pas les autres comme conservés', () => {
    const items = [backup('a.txt', 50), backup('a.avi', 50, { kind: 'video' })];
    const { paths, kept } = select(items, { keepVersions: 0, kinds: ['video'] });
    assert.deepEqual(paths, ['a.avi@50']);
    assert.deepEqual(kept.versions, { count: 0, size: 0 });
  });

  it('chansons supprimées : l’âge compte, pas le nombre de versions', () => {
    const items = [
      backup('A - B', 50, { kind: 'deleted' }),
      backup('A - B', 5, { kind: 'deleted' }),
    ];
    assert.deepEqual(select(items).paths, ['A - B@50']);
  });

  it('0 jour et 0 version : tout, y compris une sauvegarde datée du futur', () => {
    const items = [backup('a.txt', 0), backup('a.txt', -1)];
    assert.equal(select(items, { minAgeDays: 0, keepVersions: 0 }).paths.length, 2);
  });
});
