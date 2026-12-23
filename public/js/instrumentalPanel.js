// @ts-check
/**
 * Création de la piste instrumentale depuis la fiche « info » (niveau écriture) : simulation,
 * confirmation (l'audio part chez MVSEP, un service en ligne), puis suivi de la tâche de fond.
 *
 * Le suivi continue quand la fiche est fermée ou montre une autre chanson : la grille est mise à
 * jour à la fin. Les noms de fichiers sont insérés avec textContent, jamais innerHTML.
 *
 * @module instrumentalPanel
 */
import { createInstrumental, getInstrumentalJob } from './api.js';
import { t } from './i18n.js';
import { formatTime } from './previewCore.js';

/** @typedef {import('./api.js').Song} Song */
/** @typedef {import('./api.js').InstrumentalJob} InstrumentalJob */
/** @typedef {import('./api.js').InstrumentalPlan} InstrumentalPlan */

/** Intervalle de suivi (ms). */
const POLL_MS = 3000;

/**
 * Le bouton « Créer l'instrumental » est-il proposé ?
 * @param {object} options
 * @param {boolean} options.canEdit    Niveau écriture.
 * @param {boolean} options.available  Clé MVSEP configurée sur le serveur.
 * @param {{ audio?: string | null, video?: string | null, instrumental?: string | null }} options.files
 */
export function isInstrumentalOffered({ canEdit, available, files }) {
  if (!canEdit || !available || !files.audio || files.instrumental) return false;
  return files.audio.toLowerCase() !== files.video?.toLowerCase(); // vidéo qui sert de musique
}

/**
 * Texte de l'étape en cours.
 * @param {Pick<InstrumentalJob, 'step' | 'position'>} job
 * @param {(key: string, params?: Record<string, any>) => string} translate
 */
export function stepText({ step, position }, translate) {
  if (step === 'waiting' && position !== null) {
    return translate('instrumentalCreate.step.waitingPosition', { position });
  }
  return translate(`instrumentalCreate.step.${step}`);
}

/**
 * Suivi de la tâche de fond (sans DOM). Une seule tâche tourne à la fois sur le serveur.
 *
 * @param {object} options
 * @param {(songId: string) => Promise<{ data: { job: InstrumentalJob | null } }>} options.getJob
 * @param {(job: InstrumentalJob) => void} options.onStep
 * @param {(job: InstrumentalJob) => void} options.onFinished  Une seule fois par tâche.
 * @param {number} [options.pollMs]
 */
export function createJobFollower({ getJob, onStep, onFinished, pollMs = POLL_MS }) {
  /** @type {InstrumentalJob | null} */
  let job = null;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  /** Tâches dont la fin a déjà été annoncée (date de début). @type {Set<number>} */
  const announced = new Set();

  /** @param {InstrumentalJob} finished */
  function finish(finished) {
    if (announced.has(finished.startedAt)) return;
    announced.add(finished.startedAt);
    onFinished(finished);
  }

  /**
   * État actuel d'une tâche. Plus de tâche : le serveur a redémarré, elle est perdue.
   * @param {InstrumentalJob} followed
   * @returns {Promise<InstrumentalJob>}
   */
  async function refresh(followed) {
    const { data } = await getJob(followed.songId);
    return data.job ?? { ...followed, state: 'error', code: 'SEPARATION_LOST', params: null };
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(poll, pollMs);
  }

  async function poll() {
    const followed = job;
    if (!followed) return;
    const latest = await refresh(followed).catch((error) => {
      console.error(error); // coupure passagère : on réessaie
      return followed;
    });
    if (job !== followed) return; // une autre tâche est suivie depuis
    if (latest.state === 'running') {
      job = latest;
      onStep(latest);
      schedule();
      return;
    }
    job = null;
    finish(latest);
  }

  /** @param {InstrumentalJob} next */
  function follow(next) {
    const previous = job;
    job = next;
    schedule();
    // Le serveur n'accepte une nouvelle tâche que si la précédente est terminée.
    if (previous) refresh(previous).then(finish).catch(console.error);
  }

  return {
    current: () => job,
    follow,

    /**
     * Page rechargée ou autre appareil : reprend une tâche en cours, ou annonce son échec.
     * @param {string} songId
     */
    async resume(songId) {
      if (job) return;
      const { data } = await getJob(songId);
      if (job || !data.job) return;
      if (data.job.state === 'running') follow(data.job);
      if (data.job.state === 'error') finish(data.job);
    },
  };
}

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * @param {string} className
 * @param {string} text
 * @param {() => void} onClick
 * @param {boolean} isDisabled
 */
function button(className, text, onClick, isDisabled) {
  const node = /** @type {HTMLButtonElement} */ (el('button', `btn btn-sm ${className}`, text));
  node.type = 'button';
  node.disabled = isDisabled;
  node.addEventListener('click', onClick);
  return node;
}

/**
 * @param {object} options
 * @param {() => void} options.onChange  L'état a changé : redessiner la fiche.
 * @param {(job: InstrumentalJob) => void} options.onFinished  Tâche terminée (réussite ou erreur).
 * @param {(error: unknown) => string} options.errorText
 */
export function createInstrumentalPanel({ onChange, onFinished, errorText }) {
  /** Confirmation affichée. @type {{ song: Song, plan: InstrumentalPlan | null, withVocals: boolean, error: string } | null} */
  let state = null;
  let isBusy = false;
  /** Faire défiler la fiche jusqu'au panneau au prochain affichage. */
  let shouldReveal = false;
  /** Texte de l'étape affiché, mis à jour sans redessiner la fiche. @type {HTMLElement | null} */
  let stepLabel = null;
  const follower = createJobFollower({
    getJob: getInstrumentalJob,
    onStep(job) {
      if (stepLabel) stepLabel.textContent = stepText(job, t);
    },
    onFinished,
  });

  /**
   * Simulation : le serveur dit ce qu'il va faire, rien n'est envoyé.
   * @param {Song} song
   * @param {boolean} withVocals
   */
  async function preview(song, withVocals) {
    if (isBusy) return;
    const opened = { song, plan: state?.plan ?? null, withVocals, error: '' };
    state = opened;
    isBusy = true;
    onChange();
    try {
      const { data } = await createInstrumental(song.id, {
        expectedModifiedAt: song.modifiedAt,
        withVocals,
        dryRun: true,
      });
      if (state === opened) state = { ...opened, plan: data.plan };
    } catch (error) {
      if (state === opened) state = { ...opened, plan: null, error: errorText(error) };
    } finally {
      isBusy = false;
    }
    onChange();
  }

  async function start() {
    if (!state?.plan || isBusy) return;
    const opened = state;
    const { song, withVocals } = opened;
    isBusy = true;
    onChange();
    try {
      const { data } = await createInstrumental(song.id, {
        expectedModifiedAt: song.modifiedAt,
        withVocals,
      });
      if (state === opened) state = null;
      if (data.job) follower.follow(data.job);
    } catch (error) {
      if (state === opened) state = { ...opened, error: errorText(error) };
    } finally {
      isBusy = false;
    }
    onChange();
  }

  /** @param {InstrumentalJob} running */
  function progressPanel(running) {
    const panel = el('section', 'border border-info rounded p-3 mb-3');
    const line = el('div', 'd-flex align-items-center gap-2');
    line.setAttribute('role', 'status');
    stepLabel = el('span', '', stepText(running, t));
    line.append(el('span', 'spinner-border spinner-border-sm'), stepLabel);
    panel.append(
      el('h3', 'h6', t('instrumentalCreate.running')),
      line,
      el('p', 'small text-body-secondary mt-2 mb-0', t('instrumentalCreate.background')),
    );
    return panel;
  }

  /** @param {InstrumentalPlan} plan */
  function planDetails(plan) {
    const list = el('ul', 'small mb-2');
    const sent = plan.duration
      ? t('instrumentalCreate.sendsDuration', {
          file: plan.from,
          duration: formatTime(plan.duration),
        })
      : t('instrumentalCreate.sends', { file: plan.from });
    const created = [plan.instrumental, plan.vocals].filter(Boolean).join(', ');
    list.append(
      ...[
        sent,
        t('instrumentalCreate.creates', { files: created }),
        t('instrumentalCreate.updates', { files: plan.txtFiles.join(', ') }),
      ].map((text) => el('li', 'text-break', text)),
    );
    return list;
  }

  /** @param {NonNullable<typeof state>} opened */
  function vocalsOption({ song, withVocals }) {
    const wrap = el('div', 'form-check mb-2');
    const input = /** @type {HTMLInputElement} */ (el('input', 'form-check-input'));
    input.type = 'checkbox';
    input.id = 'instrumental-with-vocals';
    input.checked = withVocals;
    input.disabled = isBusy;
    input.addEventListener('change', () => preview(song, input.checked));
    const label = /** @type {HTMLLabelElement} */ (
      el('label', 'form-check-label', t('instrumentalCreate.withVocals'))
    );
    label.htmlFor = input.id;
    wrap.append(input, label);
    return wrap;
  }

  /** @param {NonNullable<typeof state>} opened */
  function confirmPanel(opened) {
    const panel = el('section', 'border border-info rounded p-3 mb-3');
    panel.append(el('h3', 'h6', t('instrumentalCreate.title')));
    if (opened.error) {
      const alert = el('div', 'alert alert-danger py-2 small', opened.error);
      alert.setAttribute('role', 'alert');
      panel.append(alert);
    }
    if (opened.plan) {
      panel.append(
        planDetails(opened.plan),
        vocalsOption(opened),
        el('p', 'small text-warning-emphasis', t('instrumentalCreate.thirdParty')),
        button('btn-primary me-2', t('instrumentalCreate.confirm'), start, isBusy),
      );
    }
    const cancel = () => {
      state = null;
      onChange();
    };
    panel.append(button('btn-outline-secondary', t('instrumentalCreate.cancel'), cancel, isBusy));
    return panel;
  }

  return {
    /** Ferme la confirmation (la tâche en cours reste suivie). */
    close() {
      state = null;
    },

    /**
     * Reprend le suivi d'une tâche lancée avant (page rechargée, autre appareil), ou montre
     * son échec.
     * @param {Song} song
     */
    resume: (song) => follower.resume(song.id),

    /**
     * Bouton « Créer l'instrumental ».
     * @param {Song} song
     */
    openButton(song) {
      const isRunning = follower.current()?.songId === song.id;
      const open = () => {
        shouldReveal = true;
        preview(song, false);
      };
      return button(
        'btn-outline-info',
        t('instrumentalCreate.open'),
        open,
        isBusy || isRunning || state?.song.id === song.id,
      );
    },

    /**
     * Panneau de confirmation ou de suivi, null s'il n'y a rien à montrer.
     * @param {Song} song  Chanson affichée dans la fiche.
     * @returns {HTMLElement | null}
     */
    render(song) {
      stepLabel = null;
      const job = follower.current();
      if (job?.songId === song.id) return progressPanel(job);
      if (state?.song.id !== song.id || (!state.plan && !state.error)) return null;
      const panel = confirmPanel(state);
      if (shouldReveal) {
        shouldReveal = false;
        // Après l'insertion dans la page par la fiche
        requestAnimationFrame(() => panel.scrollIntoView({ block: 'nearest' }));
      }
      return panel;
    },
  };
}
