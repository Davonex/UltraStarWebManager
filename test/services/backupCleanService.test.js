// @ts-check
import assert from 'node:assert/strict';
import { access, readdir, symlink, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { createBackupCleaner } from '../../src/services/backupCleanService.js';
import { createSongLibrary } from '../helpers/songLibrary.js';

const silentLogger = { info() {}, warn() {} };
const NOW = new Date('2026-12-24T12:00:00Z');
const OLD = '2026-10-01T10-00-00-000Z';
const OLDER = '2026-09-01T10-00-00-000Z';
const RECENT = '2026-12-20T10-00-00-000Z';
const ALL = Object.freeze({
  minAgeDays: 0,
  keepVersions: 0,
  kinds: ['txt', 'playlists', 'audio', 'video', 'image', 'deleted'],
  includeLastCopies: true,
});

/** @type {(() => Promise<void>)[]} */
const cleanups = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

/** @param {string} file */
const exists = (file) =>
  access(file).then(
    () => true,
    () => false,
  );

/**
 * @param {Record<string, string>} files  « lib/… », « lists/… » et « backups/… ».
 * @param {Partial<Parameters<typeof createBackupCleaner>[0]>} [options]
 */
async function setup(files, options = {}) {
  const library = await createSongLibrary({ 'lib/.keep': '', 'lists/.keep': '', ...files });
  cleanups.push(library.cleanup);
  const at = (/** @type {string} */ p) => path.join(library.root, p);
  const cleaner = createBackupCleaner({
    backupDir: at('backups'),
    songDir: at('lib'),
    playlistDir: at('lists'),
    logger: silentLogger,
    now: () => NOW,
    ...options,
  });
  return { cleaner, at };
}

/** @param {{ path: string, expected: string, isLastCopy: boolean }[]} items */
const asRequest = (items) =>
  items.map(({ path: p, expected, isLastCopy }) => ({ path: p, expected, isLastCopy }));

describe('évaluation', () => {
  it('compte par type, sépare les fichiers inconnus et ignore les journaux', async () => {
    const { cleaner } = await setup({
      'lib/A - B/a.txt': 'actuel',
      [`backups/A - B/a.${OLD}.txt`]: '12345',
      [`backups/A - B/a.${RECENT}.txt`]: '123',
      [`backups/A - B/clip.${OLD}.avi`]: '1234567890',
      [`backups/deleted/C - D.${OLD}/c.txt`]: '12',
      [`backups/deleted/C - D.${OLD}/c.mp3`]: '1234',
      [`backups/renames/${OLD}-0a1b2c3d.json`]: '{}',
      'backups/capture.png': '1234567',
    });
    const report = await cleaner.report();
    assert.equal(report.blocked, null);
    assert.equal(report.count, 4);
    assert.equal(report.size, 24);
    assert.equal(report.oldest, Date.parse('2026-10-01T10:00:00Z'));
    assert.equal(report.newest, Date.parse('2026-12-20T10:00:00Z'));
    assert.deepEqual(
      report.kinds.filter((k) => k.count > 0),
      [
        { kind: 'txt', count: 2, size: 8 },
        { kind: 'video', count: 1, size: 10 },
        { kind: 'deleted', count: 1, size: 6 },
      ],
    );
    assert.deepEqual(report.unknown, { count: 1, size: 7 });
    assert.deepEqual(report.lastCopies, { count: 2, size: 16 }); // clip.avi et « C - D »
  });

  it('dossier de sauvegardes absent : rien à montrer, pas d’erreur', async () => {
    const { cleaner } = await setup({});
    const report = await cleaner.report();
    assert.equal(report.count, 0);
    assert.equal(report.oldest, null);
  });
});

describe('simulation', () => {
  it('signale la version la plus récente d’un fichier absent comme seule copie', async () => {
    const { cleaner } = await setup({
      'lib/A - B/a.txt': 'actuel',
      'lists/fete.upl': 'actuelle',
      [`backups/A - B/a.${OLD}.txt`]: 'x',
      [`backups/A - B/perdu.${OLDER}.txt`]: 'x',
      [`backups/A - B/perdu.${OLD}.txt`]: 'x',
      [`backups/_playlists/fete.${OLD}.upl`]: 'x',
      [`backups/_playlists/perdue.${OLD}.upl`]: 'x',
    });
    const { items } = await cleaner.preview(ALL);
    assert.deepEqual(
      items
        .filter((i) => i.isLastCopy)
        .map((i) => i.path)
        .sort(),
      [`A - B/perdu.${OLD}.txt`, `_playlists/perdue.${OLD}.upl`],
    );
    assert.equal(items.length, 5);
  });

  it('bibliothèque introuvable : toute dernière version compte comme seule copie', async () => {
    const { cleaner } = await setup(
      { [`backups/A - B/a.${OLD}.txt`]: 'x' },
      { songDir: path.join('Z:', 'absent') },
    );
    assert.equal((await cleaner.report()).isLibraryMissing, true);
    const { items, kept } = await cleaner.preview({ ...ALL, includeLastCopies: false });
    assert.deepEqual(items, []);
    assert.equal(kept.lastCopies.count, 1);
  });

  it('signale les sauvegardes qui servent encore à annuler un renommage', async () => {
    const used = `A - B/a.${OLD}.txt`;
    const undone = `A - B/a.${OLDER}.txt`;
    const { cleaner } = await setup({
      'lib/A - B/a.txt': 'actuel',
      [`backups/${used}`]: 'x',
      [`backups/${undone}`]: 'x',
      [`backups/renames/${OLD}-0a1b2c3d.json`]: JSON.stringify({
        undoneAt: null,
        txts: [{ backup: used }],
      }),
      [`backups/renames/${OLDER}-0a1b2c3d.json`]: JSON.stringify({
        undoneAt: '2026-09-02T00:00:00Z',
        txts: [{ backup: undone }],
      }),
      [`backups/renames/${RECENT}-0a1b2c3d.json`]: 'illisible',
    });
    const { items } = await cleaner.preview(ALL);
    assert.deepEqual(
      items.filter((i) => i.isUsedByUndo).map((i) => i.path),
      [used],
    );
  });
});

describe('effacement', () => {
  it('n’efface que les éléments demandés et retire les dossiers vidés', async () => {
    const { cleaner, at } = await setup({
      'lib/A - B/a.txt': 'actuel',
      [`backups/A - B/a.${OLD}.txt`]: 'x',
      [`backups/C - D/c.${OLD}.txt`]: 'xyz',
      [`backups/C - D/c.${RECENT}.txt`]: 'x',
      'backups/A - B/note.md': 'à garder',
    });
    const { items } = await cleaner.preview({ ...ALL, minAgeDays: 30, includeLastCopies: false });
    assert.equal(items.length, 2);
    const results = await cleaner.apply(asRequest(items));
    assert.ok(results.every((r) => r.status === 'deleted'));
    assert.deepEqual(Object.fromEntries(results.map((r) => [r.path, r.freed])), {
      [`A - B/a.${OLD}.txt`]: 1,
      [`C - D/c.${OLD}.txt`]: 3,
    });
    assert.deepEqual(await readdir(at('backups/A - B')), ['note.md']);
    assert.deepEqual(await readdir(at('backups/C - D')), [`c.${RECENT}.txt`]);
    const last = await cleaner.preview(ALL);
    await cleaner.apply(asRequest(last.items));
    assert.equal(await exists(at('backups/C - D')), false);
    assert.equal(await exists(at('backups')), true);
    assert.equal(await exists(at('lib/A - B/a.txt')), true);
  });

  it('efface en entier le dossier d’une chanson supprimée', async () => {
    const { cleaner, at } = await setup({
      [`backups/deleted/Pop/A - B.${OLD}/a.txt`]: '12',
      [`backups/deleted/Pop/A - B.${OLD}/sous/a.mp3`]: '123',
    });
    const { items } = await cleaner.preview(ALL);
    assert.equal(items.length, 1);
    assert.equal(items[0].files, 2);
    const [result] = await cleaner.apply(asRequest(items));
    assert.deepEqual(result, { path: items[0].path, status: 'deleted', freed: 5 });
    assert.equal(await exists(at('backups/deleted')), false);
  });

  it('ignore un élément modifié ou disparu depuis la simulation', async () => {
    const { cleaner, at } = await setup({
      [`backups/A/a.${OLD}.txt`]: 'x',
      [`backups/A/b.${OLD}.txt`]: 'x',
      [`backups/deleted/C.${OLD}/c.txt`]: 'x',
    });
    const { items } = await cleaner.preview(ALL);
    await writeFile(at(`backups/A/a.${OLD}.txt`), 'modifié');
    await unlink(at(`backups/A/b.${OLD}.txt`));
    await writeFile(at(`backups/deleted/C.${OLD}/ajout.txt`), 'nouveau');
    const results = await cleaner.apply(asRequest(items));
    assert.deepEqual(Object.fromEntries(results.map((r) => [r.path, r.code])), {
      [`A/a.${OLD}.txt`]: 'BACKUP_CHANGED',
      [`A/b.${OLD}.txt`]: 'BACKUP_NOT_FOUND',
      [`deleted/C.${OLD}`]: 'BACKUP_CHANGED',
    });
    assert.ok(results.every((r) => r.status === 'skipped' && r.freed === 0));
    assert.equal((await readdir(at(`backups/deleted/C.${OLD}`))).length, 2);
  });

  it('n’efface pas une sauvegarde devenue la seule copie depuis la simulation', async () => {
    const { cleaner, at } = await setup({
      'lib/A/a.txt': 'actuel',
      [`backups/A/a.${OLD}.txt`]: 'x',
    });
    const { items } = await cleaner.preview(ALL);
    assert.equal(items[0].isLastCopy, false);
    await unlink(at('lib/A/a.txt'));
    const [result] = await cleaner.apply(asRequest(items));
    assert.equal(result.code, 'BACKUP_NOW_LAST_COPY');
    assert.equal(await exists(at(`backups/A/a.${OLD}.txt`)), true);
  });

  it('efface toutes les versions d’un fichier absent, dans n’importe quel ordre', async () => {
    const { cleaner } = await setup({
      [`backups/A/a.${OLDER}.txt`]: 'x',
      [`backups/A/a.${OLD}.txt`]: 'x',
      [`backups/A/a.${RECENT}.txt`]: 'x',
    });
    const { items } = await cleaner.preview(ALL);
    const results = await cleaner.apply(asRequest([...items].reverse()));
    assert.deepEqual(
      results.map((r) => r.status),
      ['deleted', 'deleted', 'deleted'],
    );
  });

  it('refuse tout chemin inconnu ou hors du dossier de sauvegardes', async () => {
    const { cleaner, at } = await setup({
      [`lib/A/a.${OLD}.txt`]: 'x',
      'backups/capture.png': 'x',
      [`backups/deleted/C.${OLD}/c.${OLD}.txt`]: 'x',
    });
    const paths = [
      `../lib/A/a.${OLD}.txt`,
      `A/../../lib/A/a.${OLD}.txt`,
      at(`lib/A/a.${OLD}.txt`),
      `..\\lib\\A\\a.${OLD}.txt`,
      'capture.png',
      `deleted/C.${OLD}/c.${OLD}.txt`,
      '',
      '.',
    ];
    const results = await cleaner.apply(
      paths.map((p) => ({ path: p, expected: 'x', isLastCopy: true })),
    );
    assert.deepEqual(
      results.map((r) => r.code),
      paths.map(() => 'BACKUP_REFUSED'),
    );
    assert.equal(await exists(at(`lib/A/a.${OLD}.txt`)), true);
    assert.equal(await exists(at('backups/capture.png')), true);
  });

  it('ne suit jamais un lien : ni pour compter, ni pour effacer', async () => {
    const { cleaner, at } = await setup({
      [`lib/A/a.${OLD}.txt`]: 'x',
      [`backups/deleted/C.${OLD}/c.txt`]: 'x',
    });
    // « junction » : lien de dossier possible sans droits d'administrateur sous Windows
    await symlink(at('lib/A'), at('backups/lien'), 'junction');
    await symlink(at('lib/A'), at(`backups/deleted/C.${OLD}/lien`), 'junction');
    const { items } = await cleaner.preview(ALL);
    assert.deepEqual(items, []);
    assert.equal((await cleaner.report()).unknown.count, 3);
    const results = await cleaner.apply(
      [`lien/a.${OLD}.txt`, `deleted/C.${OLD}`].map((p) => ({
        path: p,
        expected: 'x',
        isLastCopy: true,
      })),
    );
    assert.deepEqual(
      results.map((r) => r.code),
      ['BACKUP_REFUSED', 'BACKUP_REFUSED'],
    );
    assert.equal(await exists(at(`lib/A/a.${OLD}.txt`)), true);
  });

  it('un fichier verrouillé n’interrompt pas les autres', async () => {
    const locked = `a.${OLDER}.txt`;
    const { cleaner, at } = await setup(
      { [`backups/A/${locked}`]: 'x', [`backups/B/b.${OLD}.txt`]: 'x' },
      {
        async removeFile(file) {
          if (file.endsWith(locked)) throw Object.assign(new Error('verrou'), { code: 'EBUSY' });
          await unlink(file);
        },
      },
    );
    const { items } = await cleaner.preview(ALL);
    const results = await cleaner.apply(asRequest(items));
    assert.deepEqual(results, [
      { path: `A/${locked}`, status: 'error', code: 'FILE_LOCKED', freed: 0 },
      { path: `B/b.${OLD}.txt`, status: 'deleted', freed: 1 },
    ]);
    assert.equal(await exists(at(`backups/A/${locked}`)), true);
  });

  it('dit qu’un dossier supprimé n’a été effacé qu’en partie', async () => {
    const { cleaner } = await setup(
      {
        [`backups/deleted/A.${OLD}/a.txt`]: '12',
        [`backups/deleted/A.${OLD}/b.mp3`]: '123',
      },
      {
        async removeFile(file) {
          if (file.endsWith('b.mp3')) throw Object.assign(new Error('verrou'), { code: 'EBUSY' });
          await unlink(file);
        },
      },
    );
    const { items } = await cleaner.preview(ALL);
    assert.deepEqual(await cleaner.apply(asRequest(items)), [
      { path: `deleted/A.${OLD}`, status: 'error', code: 'BACKUP_PARTLY_DELETED', freed: 2 },
    ]);
  });
});

describe('dossier de sauvegardes mal placé', () => {
  const files = {
    [`lib/A/a.${OLD}.txt`]: 'chanson au nom trompeur',
    [`lists/x.${OLD}.upl`]: 'x',
    [`backups/A/a.${OLD}.txt`]: 'x',
  };
  const request = [{ path: `A/a.${OLD}.txt`, expected: 'x', isLastCopy: true }];

  /** @type {[string, string, string][]} dossier de sauvegardes, clé, dossier protégé */
  const cases = [
    ['lib', 'songDir', 'lib'],
    ['', 'songDir', 'lib'],
    ['lib/A', 'songDir', 'lib'],
    ['lists', 'playlistDir', 'lists'],
    ['backups', 'ultrastarDir', 'backups/A'],
  ];
  for (const [backupDir, key, folder] of cases) {
    it(`BACKUP_DIR = « ${backupDir || '.'} », ${key} = « ${folder} » : tout est refusé`, async () => {
      const { at } = await setup(files);
      const cleaner = createBackupCleaner({
        songDir: null,
        playlistDir: null,
        logger: silentLogger,
        [key]: at(folder),
        backupDir: at(backupDir),
      });
      const report = await cleaner.report();
      assert.equal(report.blocked, key);
      assert.equal(report.count, 0);
      await assert.rejects(cleaner.preview(ALL), { code: 'BACKUP_DIR_UNSAFE', status: 409 });
      await assert.rejects(cleaner.apply(request), { code: 'BACKUP_DIR_UNSAFE', status: 409 });
    });
  }

  it('sauvegardes rangées dans le dossier d’UltraStar : accepté', async () => {
    const { at } = await setup(files);
    const cleaner = createBackupCleaner({
      backupDir: at('backups'),
      ultrastarDir: at(''),
      songDir: at('lib'),
      playlistDir: at('lists'),
      logger: silentLogger,
    });
    assert.equal((await cleaner.report()).blocked, null);
  });
});
