// @ts-check
import assert from 'node:assert/strict';
import { readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { DEFAULT_NAMING } from '../../src/parsers/naming.js';
import { createCatalog } from '../../src/services/catalogService.js';
import { createInstrumentalCreator } from '../../src/services/instrumentalCreateService.js';
import { MvsepError } from '../../src/services/mvsepService.js';
import { createSongEditor } from '../../src/services/songEditService.js';
import { createFakeFfmpeg, FAKE_MP3, waitFor } from '../helpers/fakeFfmpeg.js';
import { createFakeMvsep } from '../helpers/fakeMvsep.js';
import { createSongLibrary, songTxt } from '../helpers/songLibrary.js';

const SOLO = songTxt({ TITLE: 'T', ARTIST: 'A', MP3: 'A - T.mp3', BPM: '300' });
const DUET = songTxt(
  { TITLE: 'T [DUET]', ARTIST: 'A', MP3: 'a - t.MP3', BPM: '300' },
  'P1\n: 0 4 0 la\nP2\n: 8 4 0 li\nE\n',
);
const INSTR = 'A - T [INSTR].mp3';

/**
 * @param {Parameters<typeof createFakeMvsep>[0]} [mvsepOptions]
 * @param {Record<string, string | Buffer>} [extra]  Autres fichiers du dossier.
 * @param {import('../../src/parsers/naming.js').NamingRules} [naming]
 */
async function setup(mvsepOptions, extra = {}, naming = DEFAULT_NAMING) {
  const files = { 'A - T.txt': SOLO, 'A - T.mp3': 'musique', ...extra };
  const library = await createSongLibrary(
    Object.fromEntries(Object.entries(files).map(([name, text]) => [`lib/s/${name}`, text])),
  );
  const logger = { info() {}, warn() {}, error() {} };
  const catalog = createCatalog({ songDir: path.join(library.root, 'lib'), logger });
  await catalog.load();
  const editor = createSongEditor({
    catalog,
    backupDir: path.join(library.root, 'backups'),
    logger,
  });
  const mvsep = createFakeMvsep(mvsepOptions);
  const creator = createInstrumentalCreator({
    catalog,
    editor,
    mvsep,
    ffmpeg: createFakeFfmpeg(),
    getNaming: () => naming,
    logger,
  });
  const folder = path.join(library.root, 'lib', 's');
  /** @param {string} name */
  const songOf = (name) => {
    const song = catalog.getSongs().find((s) => s.txtFile === name);
    assert.ok(song, name);
    return song;
  };
  /** @param {{ withVocals?: boolean, dryRun?: boolean }} [options] @param {string} [name] */
  const start = (options = {}, name = 'A - T.txt') => {
    const song = songOf(name);
    return creator.start(song.id, { expectedModifiedAt: song.modifiedAt, ...options });
  };
  const finish = async (name = 'A - T.txt') => {
    const { id } = songOf(name);
    await waitFor(() => creator.getJob(id)?.state !== 'running');
    const job = creator.getJob(id);
    assert.ok(job);
    return job;
  };
  return {
    catalog,
    creator,
    mvsep,
    folder,
    songOf,
    start,
    finish,
    list: async () => (await readdir(folder)).sort(),
    read: (/** @type {string} */ name) => readFile(path.join(folder, name), 'utf8'),
    cleanup: library.cleanup,
  };
}

/** Promesse débloquée à la demande. */
function createGate() {
  /** @type {() => void} */
  let open = () => {};
  /** @type {Promise<void>} */
  const gate = new Promise((resolve) => {
    open = resolve;
  });
  return { gate, open };
}

describe('createInstrumentalCreator', () => {
  it('simulation : plan seulement, rien n’est envoyé ni écrit', async () => {
    const app = await setup();
    try {
      const before = await app.list();
      const { plan, job } = await app.start({ dryRun: true });
      assert.deepEqual(plan, {
        from: 'A - T.mp3',
        instrumental: INSTR,
        vocals: null,
        txtFiles: ['A - T.txt'],
        duration: 10,
      });
      assert.equal(job, undefined);
      assert.deepEqual(app.mvsep.calls, []);
      assert.deepEqual(await app.list(), before);
    } finally {
      await app.cleanup();
    }
  });

  it('crée la piste, la déclare dans le .txt et met le catalogue à jour', async () => {
    const app = await setup();
    try {
      const { job } = await app.start();
      assert.equal(job?.state, 'running');
      const done = await app.finish();
      assert.equal(done.state, 'done', String(done.code));
      assert.ok(done.backup);
      assert.deepEqual(await readFile(path.join(app.folder, INSTR)), FAKE_MP3);
      assert.match(await app.read('A - T.txt'), /^#INSTRUMENTAL:A - T \[INSTR\]\.mp3$/m);
      assert.doesNotMatch(await app.read('A - T.txt'), /#VOCALS/);
      assert.equal(app.songOf('A - T.txt').hasInstrumental, true);
      assert.deepEqual(await app.list(), [INSTR, 'A - T.mp3', 'A - T.txt'].sort());
    } finally {
      await app.cleanup();
    }
  });

  it('garde aussi la voix seule si demandé', async () => {
    const app = await setup();
    try {
      await app.start({ withVocals: true });
      assert.equal((await app.finish()).state, 'done');
      assert.ok((await app.list()).includes('A - T [VOC].mp3'));
      assert.match(await app.read('A - T.txt'), /^#VOCALS:A - T \[VOC\]\.mp3$/m);
    } finally {
      await app.cleanup();
    }
  });

  it('solo et duo avec le même audio : un seul envoi, deux .txt modifiés', async () => {
    const app = await setup({}, { 'A - T [DUET].txt': DUET });
    try {
      const { plan } = await app.start({}, 'A - T [DUET].txt');
      assert.equal(plan.instrumental, INSTR);
      assert.deepEqual([...plan.txtFiles].sort(), ['A - T [DUET].txt', 'A - T.txt']);
      const job = await app.finish('A - T [DUET].txt');
      assert.equal(job.state, 'done');
      assert.equal(job.updatedIds.length, 2);
      assert.deepEqual(job.notUpdated, []);
      for (const name of plan.txtFiles) assert.match(await app.read(name), /#INSTRUMENTAL:/);
      assert.equal(app.mvsep.calls.filter((c) => c.startsWith('submit')).length, 1);
    } finally {
      await app.cleanup();
    }
  });

  it('duo avec son propre audio : [DUET] dans le nom', async () => {
    const own = DUET.replace('a - t.MP3', 'A - T [DUET].mp3');
    const app = await setup({}, { 'A - T [DUET].txt': own, 'A - T [DUET].mp3': 'duo' });
    try {
      const { plan } = await app.start({ dryRun: true }, 'A - T [DUET].txt');
      assert.equal(plan.instrumental, 'A - T [DUET] [INSTR].mp3');
      assert.deepEqual(plan.txtFiles, ['A - T [DUET].txt']);
    } finally {
      await app.cleanup();
    }
  });

  describe('refus avant tout envoi', () => {
    /** @param {Awaited<ReturnType<typeof setup>>} app @param {object} expected */
    const refused = async (app, expected) => {
      try {
        await assert.rejects(app.start(), expected);
        assert.deepEqual(app.mvsep.calls, []);
      } finally {
        await app.cleanup();
      }
    };

    it('clé absente', async () =>
      refused(await setup({ configured: false }), { code: 'MVSEP_NOT_CONFIGURED', status: 503 }));

    it('fichier cible déjà présent', async () =>
      refused(await setup({}, { [INSTR]: 'existant' }), {
        code: 'INSTRUMENTAL_TARGET_EXISTS',
        status: 409,
        params: { file: INSTR },
      }));

    it('instrumental déjà déclaré', async () =>
      refused(
        await setup(
          {},
          {
            'A - T.txt': SOLO.replace('#BPM', '#INSTRUMENTAL:i.mp3\n#BPM'),
            'i.mp3': 'instru',
          },
        ),
        { code: 'INSTRUMENTAL_EXISTS', status: 409 },
      ));

    it('pas d’audio', async () =>
      refused(await setup({}, { 'A - T.txt': SOLO.replace('A - T.mp3', 'absent.mp3') }), {
        code: 'AUDIO_NOT_FOUND',
        status: 404,
      }));

    it('la vidéo sert de musique', async () =>
      refused(
        await setup(
          {},
          {
            'A - T.txt': SOLO.replace('#MP3:A - T.mp3', '#MP3:v.mp4\n#VIDEO:v.mp4'),
            'v.mp4': 'video',
          },
        ),
        { code: 'VIDEO_IS_AUDIO', status: 409 },
      ));

    it('chanson inconnue ou modifiée depuis son affichage', async () => {
      const app = await setup();
      try {
        const { id, modifiedAt } = app.songOf('A - T.txt');
        await assert.rejects(app.creator.start('x', { expectedModifiedAt: 1 }), {
          code: 'SONG_NOT_FOUND',
        });
        await assert.rejects(app.creator.start(id, { expectedModifiedAt: modifiedAt - 60_000 }), {
          code: 'SONG_CHANGED',
        });
        assert.deepEqual(app.mvsep.calls, []);
      } finally {
        await app.cleanup();
      }
    });
  });

  it('une seule séparation à la fois ; étape et position visibles', async () => {
    const { gate, open } = createGate();
    const app = await setup({ gate });
    try {
      await app.start();
      const { id } = app.songOf('A - T.txt');
      await waitFor(() => app.creator.getJob(id)?.step === 'waiting');
      assert.equal(app.creator.getJob(id)?.position, 3);
      await assert.rejects(app.start(), { code: 'SEPARATION_BUSY', status: 409 });
      open();
      assert.equal((await app.finish()).state, 'done');
    } finally {
      await app.cleanup();
    }
  });

  it('.txt modifié pendant la séparation : modification conservée', async () => {
    const { gate, open } = createGate();
    const app = await setup({ gate });
    try {
      await app.start();
      await writeFile(path.join(app.folder, 'A - T.txt'), SOLO.replace('#BPM', '#YEAR:1999\n#BPM'));
      open();
      assert.equal((await app.finish()).state, 'done');
      const text = await app.read('A - T.txt');
      assert.match(text, /#YEAR:1999/);
      assert.match(text, /#INSTRUMENTAL:/);
    } finally {
      await app.cleanup();
    }
  });

  it('audio remplacé pendant la séparation : .txt intact, fichier conservé', async () => {
    const { gate, open } = createGate();
    const app = await setup({ gate }, { 'autre.mp3': 'autre' });
    try {
      await app.start();
      const other = SOLO.replace('A - T.mp3', 'autre.mp3');
      await writeFile(path.join(app.folder, 'A - T.txt'), other);
      open();
      assert.equal((await app.finish()).code, 'INSTRUMENTAL_NOT_DECLARED');
      assert.equal(await app.read('A - T.txt'), other);
      assert.ok((await app.list()).includes(INSTR));
    } finally {
      await app.cleanup();
    }
  });

  it('cible apparue pendant la séparation : jamais écrasée', async () => {
    const { gate, open } = createGate();
    const app = await setup({ gate });
    try {
      await app.start();
      await writeFile(path.join(app.folder, INSTR), 'le mien');
      open();
      const job = await app.finish();
      assert.equal(job.code, 'INSTRUMENTAL_TARGET_EXISTS');
      assert.deepEqual(job.params, { file: INSTR });
      assert.equal(await app.read(INSTR), 'le mien');
      assert.equal(await app.read('A - T.txt'), SOLO);
    } finally {
      await app.cleanup();
    }
  });

  it('#INSTRUMENTAL ajouté pendant la séparation : jamais remplacé', async () => {
    const { gate, open } = createGate();
    const app = await setup({ gate }, { 'mien.mp3': 'mien' });
    try {
      await app.start();
      const mine = SOLO.replace('#BPM', '#INSTRUMENTAL:mien.mp3\n#BPM');
      await writeFile(path.join(app.folder, 'A - T.txt'), mine);
      open();
      assert.equal((await app.finish()).code, 'INSTRUMENTAL_NOT_DECLARED');
      assert.equal(await app.read('A - T.txt'), mine);
    } finally {
      await app.cleanup();
    }
  });

  it('voix seule déjà déclarée : ni recréée ni remplacée', async () => {
    const own = SOLO.replace('#BPM', '#VOCALS:voix.mp3\n#BPM');
    const app = await setup({}, { 'A - T.txt': own, 'voix.mp3': 'voix' });
    try {
      const { plan } = await app.start({ withVocals: true });
      assert.equal(plan.vocals, null);
      assert.equal((await app.finish()).state, 'done');
      assert.match(await app.read('A - T.txt'), /^#VOCALS:voix\.mp3$/m);
    } finally {
      await app.cleanup();
    }
  });

  it('même modèle de nom pour les deux pistes : refusé avant l’envoi', async () => {
    const naming = { ...DEFAULT_NAMING, vocals: DEFAULT_NAMING.instrumental };
    const app = await setup({}, {}, naming);
    try {
      await assert.rejects(app.start({ withVocals: true }), { code: 'INSTRUMENTAL_TARGET_EXISTS' });
      assert.deepEqual(app.mvsep.calls, []);
    } finally {
      await app.cleanup();
    }
  });

  it('.txt renommé pendant la séparation : la chanson est retrouvée', async () => {
    const { gate, open } = createGate();
    const app = await setup({ gate });
    try {
      const { id } = app.songOf('A - T.txt');
      await app.start();
      await rename(path.join(app.folder, 'A - T.txt'), path.join(app.folder, 'neuf.txt'));
      await app.catalog.load();
      open();
      await waitFor(() => app.creator.getJob(id)?.state !== 'running');
      const job = app.creator.getJob(id);
      assert.equal(job?.state, 'done', String(job?.code));
      assert.equal(job?.currentId, app.songOf('neuf.txt').id);
      assert.match(await app.read('neuf.txt'), /#INSTRUMENTAL:/);
    } finally {
      await app.cleanup();
    }
  });

  it('chanson supprimée pendant la séparation : erreur claire, avec son nom', async () => {
    const { gate, open } = createGate();
    const app = await setup({ gate });
    try {
      const { id } = app.songOf('A - T.txt');
      await app.start();
      await rm(path.join(app.folder, 'A - T.txt'));
      await app.catalog.load();
      open();
      await waitFor(() => app.creator.getJob(id)?.state !== 'running');
      const job = app.creator.getJob(id);
      assert.equal(job?.code, 'SEPARATION_SONG_MOVED');
      assert.deepEqual(job?.params, { song: 'A - T' });
      assert.deepEqual(await app.list(), ['A - T.mp3']);
    } finally {
      await app.cleanup();
    }
  });

  it('dossier renommé pendant la séparation : la chanson est retrouvée', async () => {
    const { gate, open } = createGate();
    const app = await setup({ gate });
    try {
      const { id } = app.songOf('A - T.txt');
      await app.start();
      await rename(app.folder, `${app.folder}2`);
      await app.catalog.load();
      open();
      await waitFor(() => app.creator.getJob(id)?.state !== 'running');
      assert.equal(app.creator.getJob(id)?.state, 'done');
      assert.ok((await readdir(`${app.folder}2`)).includes(INSTR));
    } finally {
      await app.cleanup();
    }
  });

  it('page HTML, fichier vide ou piste inconnue : rien n’est enregistré', async () => {
    for (const options of [{ body: '<html>' }, { body: '' }, { files: ['mystere.mp3'] }]) {
      const app = await setup(options);
      try {
        const before = await app.list();
        await app.start({ withVocals: true });
        assert.equal((await app.finish()).code, 'MVSEP_UNEXPECTED_RESULT');
        assert.deepEqual(await app.list(), before);
        assert.equal(await app.read('A - T.txt'), SOLO);
      } finally {
        await app.cleanup();
      }
    }
  });

  it('échec chez MVSEP : raison transmise, nouvel essai possible', async () => {
    const app = await setup({
      failure: new MvsepError('MVSEP_FAILED', 'x', { reason: 'Bad file' }),
    });
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        await app.start();
        const job = await app.finish();
        assert.equal(job.code, 'MVSEP_FAILED');
        assert.deepEqual(job.params, { reason: 'Bad file' });
      }
    } finally {
      await app.cleanup();
    }
  });
});
