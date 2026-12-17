import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import { Game } from './game/Game';
import { runCpp } from './coding/engine';
import { MISSIONS, getMission, simulate, type Mission } from './missions/missions';
import { getQuiz, type QuizQuestion } from './missions/quiz';
import { Progression } from './progression/Progression';
import { audio } from './audio/Audio';
import { gameplayStart, gameplayStop, happyTime, initCrazyGames, reportProgress } from './platform/crazygames';

(self as unknown as { MonacoEnvironment: unknown }).MonacoEnvironment = {
  getWorker: () => new EditorWorker(),
};

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

const progression = new Progression();
let editor: monaco.editor.IStandaloneCodeEditor | null = null;
let currentMission: Mission = getMission(progression.currentMission) ?? MISSIONS[0];
let playing = false;
let quiz: QuizQuestion[] = [];
let quizIndex = 0;
let quizSelected = -1;
let quizPassed = false;
let quizAwaitingNext = false;

const game = new Game($<HTMLCanvasElement>('game-canvas'));

function toast(text: string, kind: 'good' | 'warn' | 'info' = 'info'): void {
  const box = $('toasts');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = text;
  box.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

async function boot(): Promise<void> {
  game.onToast = (t, k) => toast(t, k === 'warn' ? 'warn' : k === 'good' ? 'good' : 'info');
  game.onInteractPrompt = (label) => {
    const p = $('interact-prompt');
    p.classList.toggle('hidden', !label);
    if (label) $('prompt-text').textContent = label;
  };

  await game.init();
  game.start();
  game.interactables.find((i) => i.id === 'terminal')!.action = () => openTerminal();
  game.interactables.find((i) => i.id === 'generator')!.action = () => openTerminal();
  game.interactables.find((i) => i.id === 'gate')!.action = () => openTerminal();

  $('loading').classList.add('hidden');
  $('main-menu').classList.remove('hidden');
  if (progression.hasSave()) $('btn-continue').classList.remove('hidden');
  void initCrazyGames();
}

const INTRO_SLIDES = [
  { eyebrow: 'A WORLD LEFT BEHIND', title: 'The Network Went Silent', text: 'An advanced civilization vanished. Factories, towers and energy stations stand still. The world waits for someone who can speak the language of machines: C++.' },
  { eyebrow: 'MEET Q-BOT', title: 'A Friend That Needs Instructions', text: 'You find a damaged exploration robot. Its body works, but its mind is blank. Every command you write becomes an action Q-BOT performs in the real world.' },
  { eyebrow: 'YOUR QUEST', title: 'Learn. Program. Restore.', text: 'Follow the learning path: fundamentals, variables, conditions, loops, arrays and functions. Write code, pass quick quizzes, repair machines, and bring Green Valley back to life.' },
];
let introIndex = 0;

function beginGame(continueSave: boolean): void {
  audio.init();
  if (continueSave) progression.load();
  else {
    progression.reset();
    game.resetWorld();
  }
  currentMission = getMission(progression.currentMission) ?? MISSIONS[0];
  if (!continueSave) {
    introIndex = 0;
    renderIntro();
    $('intro-panel').classList.remove('hidden');
    return;
  }
  startPlaying();
}

function startPlaying(): void {
  $('intro-panel').classList.add('hidden');
  playing = true;
  $('main-menu').classList.add('hidden');
  $('hud').classList.remove('hidden');
  updateHUD();
  gameplayStart();
  toast('Q-BOT is waiting at the coding terminal. Press E or C.', 'info');
}

function renderIntro(): void {
  const slide = INTRO_SLIDES[introIndex];
  $('intro-eyebrow').textContent = slide.eyebrow;
  $('intro-title').textContent = slide.title;
  $('intro-text').textContent = slide.text;
  $('intro-dots').innerHTML = INTRO_SLIDES.map((_, i) => `<i class="${i === introIndex ? 'active' : ''}"></i>`).join('');
  $('intro-back').classList.toggle('hidden', introIndex === 0);
  $('intro-next').textContent = introIndex === INTRO_SLIDES.length - 1 ? 'Begin Quest →' : 'Continue →';
}

const LEVELS = [
  { icon: '◈', title: 'Fundamentals', desc: 'main() · cout · ;', ids: [1, 2] },
  { icon: 'x', title: 'Variables', desc: 'int · float · string', ids: [3, 4] },
  { icon: '◇', title: 'Conditions', desc: 'if · else', ids: [5] },
  { icon: '↻', title: 'Loops', desc: 'for · while', ids: [6, 7] },
  { icon: 'ƒ', title: 'Functions', desc: 'reuse code', ids: [9, 10, 12] },
  { icon: '▦', title: 'Arrays', desc: 'indexed data', ids: [8, 11] },
];

function renderLearningPath(): void {
  const currentLevel = currentMission.id;
  $('learning-path').innerHTML = LEVELS.map((level) => {
    const done = level.ids.filter((id) => progression.completed.has(id)).length;
    const pct = Math.round((done / level.ids.length) * 100);
    const state = pct === 100 ? 'done' : level.ids.includes(currentLevel) ? 'current' : '';
    return `<div class="path-node ${state}">
      <div class="path-icon">${level.icon}</div>
      <b>${level.title}</b>
      <small>${level.desc}</small>
      <div class="path-bar"><i style="width:${pct}%"></i></div>
      <small>${done}/${level.ids.length} missions</small>
    </div>`;
  }).join('');
}

function openLearningPath(): void {
  renderLearningPath();
  document.querySelectorAll('.overlay').forEach((o) => o.classList.add('hidden'));
  $('learning-path-panel').classList.remove('hidden');
  gameplayStop();
}

function updateHUD(): void {
  $('hud-level').textContent = String(progression.level);
  $('hud-xp').textContent = String(progression.xp);
  $('hud-crystals').textContent = String(progression.crystals);
  $('hud-mission').textContent = `${currentMission.id}. ${currentMission.title}`;
}

function ensureEditor(): void {
  if (editor) return;
  monaco.editor.defineTheme('code-quest', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'keyword', foreground: '5fd6f5' },
      { token: 'string', foreground: 'ffd166' },
      { token: 'number', foreground: 'c792ea' },
      { token: 'comment', foreground: '6b8092', fontStyle: 'italic' },
    ],
    colors: {
      'editor.background': '#08131e',
      'editorLineNumber.foreground': '#466078',
      'editor.lineHighlightBackground': '#102334',
    },
  });
  editor = monaco.editor.create($('editor'), {
    value: currentMission.starter,
    language: 'cpp',
    theme: 'code-quest',
    fontSize: 13,
    lineNumbers: 'on',
    automaticLayout: true,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    tabSize: 4,
    wordWrap: 'on',
  });
  new ResizeObserver(() => editor?.layout()).observe($('editor'));
  window.addEventListener('resize', () => editor?.layout());
}

function openTerminal(mission: Mission = currentMission): void {
  if (!playing) return;
  currentMission = mission;
  // Show the panel first so Monaco gets real dimensions when it is created.
  $('terminal').classList.remove('hidden');
  ensureEditor();
  editor!.setValue(mission.starter);
  $('terminal-title').textContent = `${mission.id}. ${mission.title}`;
  $('mission-instructions').textContent = mission.instructions;
  $('mission-concept').textContent = mission.concept;
  $('mission-functions').innerHTML = mission.functions.map((f) => `<code>${f}()</code>`).join('');
  $('hint-text').classList.add('hidden');
  $('console-output').textContent = '';
  $('mission-status').textContent = 'Learn the concept, then write your C++ program and press RUN.';
  $('mission-status').className = 'mission-status';
  $('lesson-title').textContent = mission.concept;
  $('lesson-text').textContent = `${mission.explanation} ${mission.instructions}`;
  $('lesson-example').textContent = mission.starter;
  quiz = getQuiz(mission);
  quizIndex = 0;
  quizSelected = -1;
  quizPassed = false;
  quizAwaitingNext = false;
  prepareLearn();
  $('lesson-overlay').classList.remove('hidden');
  audio.play('ui');
  requestAnimationFrame(() => editor?.layout());
  gameplayStop();
}

function prepareLearn(): void {
  $('learn-pane').classList.remove('hidden');
  $('quiz-pane').classList.add('hidden');
  $('step-learn').classList.add('active');
  $('step-quiz').classList.remove('active');
  $('step-code').classList.remove('active');
}

function renderQuestion(): void {
  const q = quiz[quizIndex];
  if (!q) return;
  $('quiz-progress').textContent = `QUESTION ${quizIndex + 1} OF ${quiz.length}`;
  $('quiz-question').textContent = q.question;
  $('quiz-options').innerHTML = q.options
    .map((option, i) => `<button class="quiz-option" data-index="${i}">${String.fromCharCode(65 + i)}. ${option}</button>`)
    .join('');
  $('quiz-options').querySelectorAll<HTMLButtonElement>('.quiz-option').forEach((btn) => {
    btn.onclick = () => {
      quizSelected = Number(btn.dataset.index);
      $('quiz-options').querySelectorAll('.quiz-option').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
      $('quiz-feedback').textContent = '';
      $('quiz-feedback').className = 'quiz-feedback';
    };
  });
  $('quiz-feedback').textContent = '';
  $('quiz-feedback').className = 'quiz-feedback';
  $('check-quiz').textContent = 'Check Answer';
  $('check-quiz').classList.remove('hidden');
  $('to-code').classList.add('hidden');
  quizAwaitingNext = false;
  $('step-learn').classList.remove('active');
  $('step-quiz').classList.add('active');
}

function checkQuiz(): void {
  const q = quiz[quizIndex];
  if (!q) return;
  if (quizAwaitingNext) {
    if (quizIndex + 1 < quiz.length) {
      quizIndex++;
      quizSelected = -1;
      renderQuestion();
    } else {
      quizPassed = true;
      $('quiz-question').textContent = 'Great job! You understand the concept.';
      $('quiz-options').innerHTML = '';
      $('quiz-feedback').textContent = 'You are ready to write the code.';
      $('quiz-feedback').className = 'quiz-feedback good';
      $('check-quiz').classList.add('hidden');
      $('to-code').classList.remove('hidden');
      $('step-quiz').classList.remove('active');
      $('step-code').classList.add('active');
      audio.play('success');
    }
    return;
  }
  if (quizSelected < 0) {
    $('quiz-feedback').textContent = 'Choose an answer first.';
    $('quiz-feedback').className = 'quiz-feedback bad';
    return;
  }
  if (quizSelected === q.answer) {
    $('quiz-feedback').textContent = `✓ Correct! ${q.explanation}`;
    $('quiz-feedback').className = 'quiz-feedback good';
    $('check-quiz').textContent = quizIndex + 1 < quiz.length ? 'Next Question →' : 'Finish Quiz →';
    quizAwaitingNext = true;
    audio.play('success');
  } else {
    $('quiz-feedback').textContent = `✗ Not quite. ${q.explanation} Try again.`;
    $('quiz-feedback').className = 'quiz-feedback bad';
    audio.play('error');
  }
}

function closeTerminal(): void {
  $('terminal').classList.add('hidden');
  gameplayStart();
}

function runCode(): void {
  if (!editor) return;
  if (!quizPassed) {
    toast('Finish the lesson quiz before writing code.', 'warn');
    return;
  }
  const source = editor.getValue();
  audio.play('run');
  const result = runCpp(source, currentMission.functions, {
    energy: 42,
    distanceToObjective: () => 10,
    message: (t) => toast(t, 'good'),
  });

  const lines = [...result.output];
  if (!result.ok) {
    for (const e of result.errors) lines.push(`ERROR (line ${e.line}): ${e.message}`);
    $('console-output').textContent = lines.join('\n') || 'No output.';
    $('mission-status').textContent = 'Program has errors. Read the message and try again.';
    $('mission-status').className = 'mission-status error';
    audio.play('error');
    return;
  }
  lines.push(`Program finished: ${result.steps} instructions, ${result.calls.length} game commands.`);
  $('console-output').textContent = lines.join('\n');
  $('mission-status').textContent = 'Executing Q-BOT program…';

  const simulated = simulate(result.calls);
  const success = currentMission.success(result, simulated);
  game.playProgram(result.calls.map((c) => ({ name: c.name, args: c.args })), () => {
    if (success) {
      const alreadyDone = progression.completed.has(currentMission.id);
      progression.complete(currentMission);
      updateHUD();
      happyTime();
      if (!alreadyDone) showCompletion(currentMission);
      $('mission-status').textContent = 'Mission complete!';
      $('mission-status').className = 'mission-status success';
      audio.play('success');
    } else {
      $('mission-status').textContent = `Not quite. ${currentMission.explanation} Try: ${currentMission.hints[0]}`;
      $('mission-status').className = 'mission-status warn';
    }
  });
}

function showCompletion(mission: Mission): void {
  $('complete-title').textContent = mission.title;
  $('complete-explanation').textContent = mission.explanation;
  $('complete-reward').textContent = `+${mission.reward.xp} XP  ·  +${mission.reward.crystals} 💎`;
  $('complete-panel').classList.remove('hidden');
  reportProgress(Math.round((progression.completed.size / MISSIONS.length) * 100));
  advanceTimer = window.setTimeout(advanceAfterCompletion, 4500);
}

let advanceTimer: number | undefined;
function advanceAfterCompletion(): void {
  window.clearTimeout(advanceTimer);
  $('complete-panel').classList.add('hidden');
  const next = getMission(currentMission.id + 1);
  if (next && next.id <= progression.unlocked) openTerminal(next);
  else closeTerminal();
  gameplayStart();
}

function renderMissionBoard(): void {
  const list = $('mission-list');
  const unlocked = progression.unlocked;
  list.innerHTML = MISSIONS.map((m) => {
    const done = progression.completed.has(m.id);
    const locked = m.id > unlocked;
    return `<div class="mission-row ${done ? 'done' : ''}" data-id="${m.id}">
      <div><small>${m.region} · ${m.difficulty}</small><b>${m.id}. ${m.title}</b></div>
      <div>${done ? '✓ Complete' : locked ? '🔒 Locked' : `<button class="btn ghost small open-mission" data-id="${m.id}">Start</button>`}</div>
    </div>`;
  }).join('');
  list.querySelectorAll<HTMLButtonElement>('.open-mission').forEach((btn) => {
    btn.onclick = () => {
      const m = getMission(Number(btn.dataset.id));
      if (!m) return;
      $('mission-board').classList.add('hidden');
      openTerminal(m);
    };
  });
}

function renderInventory(): void {
  $('inventory-list').innerHTML = `
    <div class="mission-row"><span>💎 Energy crystals</span><b>${progression.crystals}</b></div>
    <div class="mission-row"><span>🔧 Repair kits</span><b>${progression.inventory.repairKits}</b></div>
    <div class="mission-row"><span>⚙️ Components</span><b>${progression.inventory.components}</b></div>
    <div class="mission-row"><span>⭐ Level</span><b>${progression.level}</b></div>`;
}

function renderMap(): void {
  const map = $('world-map');
  map.innerHTML = `
    <div class="map-dot player" style="left:50%;top:55%"></div>
    <div class="map-dot" style="left:35%;top:58%" title="Generator"></div>
    <div class="map-dot" style="left:47%;top:62%" title="Coding terminal"></div>
    <div class="map-dot" style="left:50%;top:72%" title="Locked gate"></div>
    <div class="map-dot locked" style="left:78%;top:30%" title="Locked region"></div>
    <div class="mission-row" style="position:absolute;left:12px;bottom:10px;width:220px">Green Valley · ${progression.completed.size}/${MISSIONS.length} missions</div>`;
}

function togglePanel(id: string): void {
  const panel = $(id);
  const wasHidden = panel.classList.contains('hidden');
  document.querySelectorAll('.overlay').forEach((o) => o.classList.add('hidden'));
  if (wasHidden) {
    panel.classList.remove('hidden');
    if (id === 'mission-board') renderMissionBoard();
    if (id === 'inventory-panel') renderInventory();
    if (id === 'map-panel') renderMap();
    gameplayStop();
  } else gameplayStart();
}

function bindUI(): void {
  $('btn-new').onclick = () => beginGame(false);
  $('btn-continue').onclick = () => beginGame(true);
  $('btn-path').onclick = openLearningPath;
  $('intro-next').onclick = () => {
    audio.play('ui');
    if (introIndex < INTRO_SLIDES.length - 1) { introIndex++; renderIntro(); }
    else startPlaying();
  };
  $('intro-back').onclick = () => {
    if (introIndex > 0) { introIndex--; renderIntro(); }
  };
  $('terminal-close').onclick = closeTerminal;
  $('to-quiz').onclick = () => {
    $('learn-pane').classList.add('hidden');
    $('quiz-pane').classList.remove('hidden');
    renderQuestion();
  };
  $('back-to-learn').onclick = prepareLearn;
  $('check-quiz').onclick = checkQuiz;
  $('to-code').onclick = () => {
    $('lesson-overlay').classList.add('hidden');
    requestAnimationFrame(() => editor?.layout());
    toast('Now write your C++ solution and press RUN.', 'info');
  };
  $('run-btn').onclick = runCode;
  $('reset-btn').onclick = () => editor?.setValue(currentMission.starter);
  $('clear-btn').onclick = () => editor?.setValue('');
  $('hint-btn').onclick = () => {
    $('hint-text').textContent = currentMission.hints.join('  •  ');
    $('hint-text').classList.remove('hidden');
  };
  $('complete-continue').onclick = () => {
    window.clearTimeout(advanceTimer);
    advanceAfterCompletion();
  };
  $('resume-btn').onclick = () => togglePanel('pause-panel');
  document.querySelectorAll('.close-panel').forEach((b) => {
    b.addEventListener('click', () => {
      document.querySelectorAll('.overlay').forEach((o) => o.classList.add('hidden'));
      gameplayStart();
    });
  });

  window.addEventListener('keydown', (e) => {
    if (!playing) return;
    if (!$('terminal').classList.contains('hidden')) {
      if (e.code === 'Escape') closeTerminal();
      return;
    }
    if (e.code === 'KeyC') { e.preventDefault(); openTerminal(); }
    if (e.code === 'Tab') { e.preventDefault(); togglePanel('mission-board'); }
    if (e.code === 'KeyI') togglePanel('inventory-panel');
    if (e.code === 'KeyM') togglePanel('map-panel');
    if (e.code === 'KeyL') openLearningPath();
    if (e.code === 'Escape') togglePanel('pause-panel');
  });
}

bindUI();
boot().catch((err) => {
  console.error(err);
  $('loading-text').textContent = `Failed to start: ${(err as Error).message}`;
});

// Debug handle for automated tests and development.
(window as unknown as { CODE_QUEST: unknown }).CODE_QUEST = {
  game, progression, openTerminal, runCode, beginGame, MISSIONS, getMission,
  get editor() { return editor; },
  get mission() { return currentMission; },
};
