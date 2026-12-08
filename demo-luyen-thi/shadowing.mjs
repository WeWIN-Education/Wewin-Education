import {getLanguage} from './language.mjs';
import {escapeHTML as esc} from './learning-ui.mjs';
import {gradeShadowing, pickRecognition} from './shadowing-score.mjs';
import {canRecordShadowing, startShadowingCapture, useRecordedSpeech} from './shadowing-capture.mjs';
import {createRecordedRecognizer} from './shadowing-asr.mjs';
import {shadowingLessons, practiceRange, cueAtTime} from './shadowing-lessons.mjs';

const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const copy = (vi, en) => getLanguage() === 'en' ? en : vi;
const button = (name, action, attrs = '', style = '') =>
  `<button class="btn ${style}" type="button" data-shadow="${action}" ${attrs}>${name}</button>`;
const libraryUrl = '?screen=shadowing';
const playIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>';

function lessonScores(lesson) {
  if (!lesson) return {};
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem('wewin_shadowing_progress_' + lesson.id + '-v1') || '{}');
    return Object.fromEntries(Object.entries(saved || {}).filter(([key, value]) => /^(?:group:)?\d+$/.test(key) && Number.isInteger(value) && value >= 0 && value <= 100));
  } catch { return {}; }
}

function libraryMarkup() {
  const lang = getLanguage();
  return `<section class="shadowing shadow-library" aria-labelledby="shadowing-title">
    <header class="shadow-heading"><div><h1 id="shadowing-title">Shadowing</h1>
      <p>${copy('Chọn một truyện để nghe và nhắc lại theo lời mẫu.', 'Choose a story to listen and repeat.')}</p>
    </div></header>
    <ul class="shadow-catalog" aria-label="${copy('Bài luyện Shadowing', 'Shadowing lessons')}">
      ${shadowingLessons.map((item, i) => {
        const image = 'https://i.ytimg.com/vi/' + item.id + '/';
        const progress = lessonScores(item);
        const completed = item.cues.filter((_, j) => progress[j] !== undefined).length;
        return `<li>
          <a class="shadow-card" href="${libraryUrl}&amp;lesson=${item.id}" data-shadow-route="${item.id}">
            <div class="shadow-card-cover">
              <img src="${image}maxresdefault.jpg" srcset="${image}mqdefault.jpg 320w, ${image}maxresdefault.jpg 1280w"
                sizes="(max-width: 559px) calc(100vw - 32px), (max-width: 1099px) 45vw, 405px"
                width="1280" height="720" loading="${i < 3 ? 'eager' : 'lazy'}" decoding="async" alt="">
              <span class="shadow-card-play">${playIcon}</span>
              <span class="shadow-duration" aria-label="${copy('Thời lượng', 'Duration')} ${clock(item.duration)}">${clock(item.duration)}</span>
            </div>
            <div class="shadow-card-copy">
              <h2>${esc(copy(item.titleVi, item.titleEn))}</h2>
              <p lang="${lang === 'en' ? 'vi' : 'en'}">${esc(copy(item.titleEn, item.titleVi))}</p>
              <span class="shadow-card-meta">${completed ? copy(`Đã luyện ${completed}/${item.cues.length} đoạn`, `${completed}/${item.cues.length} clips practised`) : copy(`${item.cues.length} đoạn luyện`, `${item.cues.length} practice clips`)}</span>
            </div>
          </a>
        </li>`;
      }).join('')}
    </ul>
  </section>`;
}
function timedWords(cue) {
  const words = cue.text.split(/\s+/);
  const weights = words.map(word => Math.max(2, word.replace(/[^\p{L}\p{N}]/gu,'').length) + (/[.!?]$/.test(word) ? 2.5 : /[,;:]$/.test(word) ? 1.5 : 0));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let elapsed = 0;
  return words.map((text, i) => {
    const start = cue.start + (cue.end - cue.start) * elapsed / total;
    elapsed += weights[i];
    return {text, start};
  });
}

let apiLoading;
function youtubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!apiLoading) {
    apiLoading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const previous = window.onYouTubeIframeAPIReady;
      function complete(error) {
        clearTimeout(timeout);
        window.onYouTubeIframeAPIReady = previous;
        if (error) { script.remove(); reject(error); }
        else resolve(window.YT);
      }
      const timeout = setTimeout(() => complete(Error('YouTube timeout')), 12000);
      window.onYouTubeIframeAPIReady = () => {
        try { previous?.(); } finally { complete(); }
      };
      script.async = true;
      script.src = 'https://www.youtube.com/iframe_api';
      script.onerror = () => complete(Error('YouTube unavailable'));
      document.head.append(script);
    }).catch(error => { apiLoading = null; throw error; });
  }
  return apiLoading;
}

export function createShadowing({initialLesson = '', onLessonChange = () => {}} = {}) {
  const recordedRecognizer = createRecordedRecognizer();
  const recordedMode = useRecordedSpeech(globalThis.navigator) || !(globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition);
  let host, shell, player, playerTimer, ready = false, loadingPlayer = false, playerError = false, playbackRate = 1, playing = false;
  let index = 0, whole = false, translation = true, selectedCue = null, animation = null, auto = false, autoTimer, awaitingNext = false;
  let activeLine = -1, activeWord = -1, paintedLine, paintedWords = [], followSpeech = true, clipFinished = false;
  let state = 'idle', recording, captureScope, recordTimer, recordStarted, recordLimit, transcript = '', issue = '';
  const takes = new Map();
  let lesson = shadowingLessons.find(item => item.id === initialLesson);
  let checkingRecording = '';
  const storageKey = () => 'wewin_shadowing_progress_' + lesson.id + '-v1';
  const videoUrl = () => 'https://www.youtube.com/watch?v=' + lesson.id;
  let scores = lessonScores(lesson);
  let cues = lesson?.cues || [];
  let cueWords = cues.map(timedWords);

  const busy = () => state !== 'idle';
  const selected = () => cues[index];
  const sample = () => practiceRange(cues, index, whole);
  const show = selector => shell?.querySelector(selector);
  const takeKey = () => whole ? 'group:' + index : index;
  const clearAuto = () => { auto = awaitingNext = false; clearTimeout(autoTimer); };

  function saveTake(key, take) {
    const old = takes.get(key);
    if (old?.recordingUrl) URL.revokeObjectURL(old.recordingUrl);
    takes.set(key, take);
  }

  function resultMarkup() {
    const {result, recordingUrl, text = '', issue: takeIssue} = takes.get(takeKey()) || {};
    const labels = {correct: copy('Đúng', 'Correct'), incorrect: copy('Sai khác', 'Different'), missing: copy('Thiếu', 'Missing'), extra: copy('Thừa', 'Extra')};
    const replay = recordingUrl ? `<div class="shadow-replay"><strong>${copy('Nghe giọng của bạn', 'Your recording')}</strong><audio controls preload="metadata" src="${esc(recordingUrl)}" aria-label="${copy('Bản ghi của bạn', 'Your recording')}"></audio></div>` : '';
    if (!result) return `${takeIssue && !issue ? `<p class="shadow-error">${esc(takeIssue)}</p>` : ''}${replay}`;
    return `<section class="shadow-result" aria-label="${copy('Kết quả đối chiếu', 'Match result')}">
      <div class="shadow-result-top"><div><h3>${copy('Kết quả luyện nói', 'Speaking result')}</h3><p>${copy('Điểm so sánh các từ nghe được với lời mẫu, không đánh giá phát âm.', 'This score compares the words heard with the sample. It does not assess pronunciation.')}</p></div><strong role="status">${result.score}%</strong></div>
      <dl class="shadow-stats">${Object.entries(labels).map(([key, value]) => `<div><dt>${value}</dt><dd>${result.counts[key]}${key === 'correct' ? '/' + result.total : ''}</dd></div>`).join('')}</dl>
      <div class="shadow-alignment" lang="en">${result.results.map(item => `<span class="shadow-word-result is-${item.status}" title="${labels[item.status]}">${esc(item.expected || item.actual)}${item.status === 'incorrect' ? `<del>${esc(item.actual)}</del>` : ''}${item.status !== 'correct' ? `<small lang="${getLanguage()}">${labels[item.status]}</small>` : ''}</span>`).join('')}</div>
      <p class="shadow-heard"><strong>${copy('Máy nghe được', 'Words heard')}</strong><br><span lang="en">${esc(text)}</span></p>
      ${replay}
      ${awaitingNext ? `<div class="shadow-review-next"><p>${copy('Xem lại kết quả rồi bấm tiếp tục khi bạn sẵn sàng.', 'Review your result, then continue when you are ready.')}</p>${button(copy('Tiếp tục luyện', 'Continue practice'), 'continue', '', 'primary')}</div>` : ''}
    </section>`;
  }

  function renderParts() {
    if (!shell?.isConnected) return;
    const buttons = show('.shadow-sentences');
    const deck = show('.shadow-studio');
    const clicked = shell.contains(document.activeElement) ? document.activeElement.dataset.shadow : '';
    const activeIndex = shell.contains(document.activeElement) ? document.activeElement.dataset.index : '';
    const progress = cues.filter((_, i) => scores[i] !== undefined).length;
    show('.shadow-progress').textContent = copy(`Đã luyện ${progress}/${cues.length} đoạn`, `${progress}/${cues.length} clips practised`);
    buttons.innerHTML = cues.map((cue, i) => `<button type="button" class="shadow-cue" data-shadow="select" data-index="${i}" aria-pressed="${index === i}" ${busy() ? 'disabled' : ''}>
      <span class="shadow-cue-meta"><span>${clock(cue.start + .2)}</span>${scores[i] === undefined ? '' : `<strong>${scores[i]}%</strong>`}</span>
      <span class="shadow-cue-copy"><strong lang="en">${cueWords[i].map(word => `<span>${esc(word.text)}</span>`).join(' ')}</strong>${translation ? `<span>${esc(cue.vi)}</span>` : ''}</span>
    </button>`).join('');
    const canRecord = canRecordShadowing();
    const group = sample();
    const prompt = whole ? cues.slice(index, group.last + 1).map((_, offset) =>
      cueWords[index + offset].map((word, i) => `<span data-cue="${index + offset}" data-word="${i}">${esc(word.text)}</span>`).join(' ')).join(' ') :
      cueWords[index].map((word, i) =>
        `<button class="shadow-timed-word" type="button" data-shadow="word" data-index="${i}" data-cue="${index}" data-word="${i}" ${!ready || busy() ? 'disabled' : ''}>${esc(word.text)}</button>`).join(' ');
    const micLabel = ({
      starting: copy('Đang mở micro…', 'Opening microphone…'),
      recording: copy('Dừng ghi âm', 'Stop recording'),
      processing: copy('Đang chấm…', 'Checking…'),
    })[state] || (takes.has(takeKey()) ? copy('Ghi âm lại', 'Record again') : copy('Ghi âm', 'Record'));
    deck.innerHTML = `
      <div class="shadow-mode" role="group" aria-label="${copy('Chế độ luyện', 'Practice mode')}">
        ${button(copy('Từng đoạn', 'By clip'), 'clip', `aria-pressed="${!whole}" ${busy() ? 'disabled' : ''}`)}
        ${button(copy('Nhóm đoạn', 'Clip group'), 'whole', `aria-pressed="${whole}" ${busy() ? 'disabled' : ''}`)}
      </div>
      <div class="shadow-prompt">
        <header><h2>${whole && group.last > index ? copy(`Nhắc lại đoạn ${index + 1}–${group.last + 1}`, `Repeat clips ${index + 1}–${group.last + 1}`) : copy(`Nhắc lại đoạn ${index + 1}`, `Repeat clip ${index + 1}`)}</h2></header>
        <p class="shadow-model" lang="en">${prompt}</p>
        <p class="shadow-clock" ${state === 'recording' ? '' : 'hidden'}></p>
        <p class="shadow-live" lang="en" ${state === 'recording' || state === 'processing' ? '' : 'hidden'}>${esc(transcript)}</p>
        <p class="shadow-checking" role="status" ${checkingRecording ? '' : 'hidden'}>${esc(checkingRecording)}</p>
        <p class="shadow-error" role="alert" ${issue ? '' : 'hidden'}>${esc(issue)}</p>
        ${canRecord ? '' : `<p class="shadow-note">${copy('Bạn có thể nghe mẫu ở đây. Để ghi âm, hãy mở trang bằng Chrome, Edge hoặc Safari.', 'You can listen here. To record, open this page in Chrome, Edge or Safari.')}</p>`}
      </div>
      <div class="shadow-actions">
        ${button(copy('Đoạn trước', 'Previous clip'), 'previous', busy() || index === 0 ? 'disabled' : '')}
        ${button(copy('Nghe đoạn mẫu', 'Listen to clip'), 'listen', !ready || busy() ? 'disabled' : '')}
        ${button(micLabel, 'record', ` ${(!canRecord || state === 'starting' || state === 'processing') ? 'disabled' : ''}`, state === 'recording' ? 'shadow-stop' : 'primary')}
        ${button(copy('Đoạn tiếp', 'Next clip'), 'next', busy() || group.last >= cues.length - 1 ? 'disabled' : '')}
      </div>
      <div class="shadow-shortcuts">${whole ? '' : button(auto ? copy('Tắt luyện tự động', 'Stop auto-practice') : copy('Luyện tự động', 'Auto-practice'), 'auto', `aria-pressed="${auto}" ${!auto && (!ready || !canRecord || busy()) ? 'disabled' : ''}`)}
        <small>${copy('Phím tắt R nghe lại · M ghi/dừng · ← → đổi đoạn', 'R replay · M record/stop · ← → change clip')}</small>
      </div>
      ${!busy() ? resultMarkup() : ''}`;
    show('.shadow-load').hidden = ready || !!player;
    show('.shadow-load-text').textContent = loadingPlayer ? copy('Đang mở video…', 'Opening video…') :
      playerError ? copy('Chưa mở được video. Bạn có thể thử lại hoặc mở video gốc.', 'The video did not open. Try again or open the original video.') :
      copy('Mở video để nghe từng đoạn hội thoại.', 'Load the video to listen to the dialogue clips.');
    show('[data-shadow="load"]').disabled = loadingPlayer;
    show('.shadow-speed').disabled = !ready || busy();
    show('.shadow-speed').value = String(playbackRate);
    show('.shadow-source').href = videoUrl() + '&t=' + Math.floor(selected().start) + 's';
    if (clicked) {
      const targets = [...shell.querySelectorAll('[data-shadow]')];
      targets.find(el => el.dataset.shadow === clicked && el.dataset.index === activeIndex)?.focus({preventScroll: true});
    }
    paintNarration(activeLine, activeWord);
  }

  function revealLine(line, center = false) {
    const list = show('.shadow-sentences');
    const row = list?.children[line];
    if (!row) return;
    const top = row.offsetTop - 4;
    const bottom = row.offsetTop + row.offsetHeight + 4;
    const height = list.clientHeight;
    if (center || top < list.scrollTop || bottom > list.scrollTop + height) {
      list.scrollTop = Math.max(0, top - (center ? height * .24 : Math.min(48, height * .14)));
    }
  }

  function paintNarration(line, word) {
    paintedLine?.classList.remove('is-speaking');
    paintedWords.forEach(node => node.classList.remove('is-current'));
    const row = show('.shadow-sentences')?.children[line];
    paintedLine = row;
    row?.classList.add('is-speaking');
    const caption = show('.shadow-video-caption');
    if (caption) {
      caption.hidden = line < 0;
      if (caption.dataset.cue !== String(line)) {
        caption.dataset.cue = line;
        caption.innerHTML = line < 0 ? '' : cueWords[line].map(item => `<span>${esc(item.text)}</span>`).join(' ');
      }
    }
    paintedWords = [
      row?.querySelector('strong')?.children[word],
      caption?.children[word],
      word < 0 ? null : show(`.shadow-model [data-cue="${line}"][data-word="${word}"]`),
    ].filter(Boolean);
    paintedWords.forEach(node => node.classList.add('is-current'));
  }

  function syncNarration(time, freePlayback = false) {
    const line = cueAtTime(cues, time);
    const word = line < 0 ? -1 : cueWords[line].findLastIndex(item => item.start <= time);
    const lineChanged = line !== activeLine;
    if (!lineChanged && word === activeWord) return;
    activeLine = line;
    activeWord = word;
    // Playback can follow the current line without taking a result away.
    if (line >= 0 && line !== index && freePlayback && !awaitingNext && !takes.has(takeKey())) {
      index = line;
      renderParts();
    } else paintNarration(line, word);
    if (followSpeech && lineChanged) revealLine(line);
  }

  function clearNarration() {
    activeLine = activeWord = -1;
    paintNarration(-1, -1);
  }

  function setFollowSpeech(follow) {
    followSpeech = follow;
    const button = show('[data-shadow="follow"]');
    if (button) button.hidden = follow;
    if (follow) revealLine(activeLine < 0 ? index : activeLine, true);
  }

  function settleClip() {
    selectedCue = null;
    clipFinished = true;
    cancelAnimationFrame(animation);
    activeWord = -1;
    if (activeLine >= 0) paintNarration(activeLine, activeWord);
    player?.pauseVideo?.();
    if (auto && !awaitingNext) autoTimer = setTimeout(() => { if (auto && !awaitingNext) beginRecording(); }, 250);
  }

  function tick() {
    if (!ready || !playing) return;
    const time = player.getCurrentTime();
    if (selectedCue && time >= selectedCue.end) {
      settleClip();
      return;
    }
    syncNarration(time, !selectedCue);
    animation = requestAnimationFrame(tick);
  }

  async function loadPlayer() {
    if (ready || loadingPlayer) return;
    const container = shell;
    if (playerError) { player?.destroy?.(); player = null; }
    playerError = false;
    loadingPlayer = true;
    show('.shadow-load-text').textContent = copy('Đang mở video…', 'Loading video…');
    show('[data-shadow="load"]').disabled = true;
    function fail() {
      if (shell !== container) return;
      clearTimeout(playerTimer);
      clearAuto();
      ready = false;
      loadingPlayer = false;
      playerError = true;
      player?.destroy?.();
      player = null;
      clearNarration();
      show('.shadow-video').replaceChildren();
      renderParts();
    }
    try {
      const yt = await youtubeApi();
      if (shell !== container || !container.isConnected) return;
      const embed = document.createElement('iframe');
      embed.src = `https://www.youtube-nocookie.com/embed/${lesson.id}?enablejsapi=1&playsinline=1&rel=0&origin=${encodeURIComponent(location.origin)}`;
      embed.title = copy(lesson.titleVi, lesson.titleEn);
      embed.referrerPolicy = 'strict-origin-when-cross-origin';
      embed.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
      embed.allowFullscreen = true;
      show('.shadow-load').hidden = true;
      show('.shadow-video').replaceChildren(embed);
      playerTimer = setTimeout(fail, 12000);
      player = new yt.Player(embed, {events: {
        onReady() {
          if (shell !== container || playerError) return;
          clearTimeout(playerTimer);
          loadingPlayer = false;
          ready = true;
          renderParts();
        },
        onStateChange(event) {
          if (shell !== container) return;
          playing = event.data === yt.PlayerState.PLAYING;
          cancelAnimationFrame(animation);
          if (playing && busy()) { player.pauseVideo(); return; }
          if (playing) {
            clipFinished = false;
            tick();
          } else if (event.data === yt.PlayerState.ENDED && selectedCue) settleClip();
          else if (event.data === yt.PlayerState.PAUSED && !clipFinished && !busy()) syncNarration(player.getCurrentTime());
        },
        onError: fail,
        onAutoplayBlocked() {
          if (shell !== container) return;
          clearAuto();
          issue = copy('Hãy bấm Phát trên video để nghe mẫu.', 'Press Play on the video to listen.');
          renderParts();
        },
      }});
    } catch { fail(); }
  }

  function listen(start = selected().start) {
    if (!ready || busy()) return;
    clearTimeout(autoTimer);
    show('.shadow-replay audio')?.pause();
    clipFinished = false;
    selectedCue = sample();
    setFollowSpeech(true);
    player.seekTo(start, true);
    player.setPlaybackRate(playbackRate);
    player.playVideo();
  }

  function select(i, seek = true) {
    if (busy() || i < 0 || i >= cues.length) return;
    index = i;
    issue = '';
    selectedCue = null;
    clipFinished = true;
    clearNarration();
    if (ready && seek) {
      player.pauseVideo();
      player.seekTo(selected().start, true);
      player.pauseVideo();
    }
    renderParts();
    setFollowSpeech(true);
  }

  function next() {
    const nextIndex = sample().last + 1;
    if (busy() || nextIndex >= cues.length) return;
    const resume = auto && awaitingNext;
    if (resume) {
      awaitingNext = false;
      select(nextIndex, false);
      listen();
      show('[data-shadow="next"]')?.focus({preventScroll: true});
    } else {
      clearAuto();
      select(nextIndex);
    }
  }

  function captureError(code) {
    if (code === 'NotAllowedError' || code === 'not-allowed') return copy('Hãy cho phép dùng micro để ghi âm.', 'Allow microphone access to record.');
    return copy('Chưa ghi âm được. Hãy kiểm tra micro rồi thử lại.', 'Recording did not start. Check the microphone and try again.');
  }

  async function beginRecording() {
    if (busy() || !canRecordShadowing()) return;
    clearTimeout(autoTimer);
    if (ready) player.pauseVideo();
    selectedCue = null;
    clearNarration();
    awaitingNext = false;
    transcript = '';
    issue = '';
    state = 'starting';
    const scope = new AbortController();
    captureScope = scope;
    const {text: reference, start, end} = sample();
    recordLimit = Math.min(30, Math.max(4, Math.round((end - start) * 2 + 2)));
    renderParts();
    try {
      const started = await startShadowingCapture({
        signal: scope.signal,
        liveRecognition: !recordedMode,
        onText(value) {
          if (scope.signal.aborted) return;
          transcript = value;
          const live = show('.shadow-live');
          if (live) live.textContent = value;
        },
        onError(code) {
          if (scope.signal.aborted) return;
          issue = captureError(code);
          clearAuto();
          if (state === 'recording') finishRecording(reference);
        },
      });
      if (scope.signal.aborted) return;
      recording = started;
      state = 'recording';
      recordStarted = Date.now();
      renderParts();
      const update = () => {
        const elapsed = (Date.now() - recordStarted) / 1000;
        const time = show('.shadow-clock');
        if (time) time.textContent = `${copy('Đang ghi', 'Recording')} · ${clock(elapsed)} / ${clock(recordLimit)}`;
        if (elapsed >= recordLimit) finishRecording(reference);
      };
      if (issue) { finishRecording(reference); return; }
      recordTimer = setInterval(update, 200);
      update();
    } catch (error) {
      if (scope.signal.aborted) return;
      issue = captureError(error.name);
      clearAuto();
      state = 'idle';
      captureScope = null;
      renderParts();
    }
  }

  async function finishRecording(reference = sample().text) {
    if (state !== 'recording') return;
    const scope = captureScope;
    const key = takeKey();
    state = 'processing';
    clearInterval(recordTimer);
    renderParts();
    try {
      const out = await recording.stop();
      if (scope.signal.aborted) return;
      transcript = pickRecognition(reference, out.segments) || transcript.trim();
      if (!transcript && out.audio.size) {
        checkingRecording = copy('Đang chuẩn bị chấm. Lần đầu có thể lâu hơn.', 'Getting your result ready. The first try may take a little longer.');
        renderParts();
        try {
          transcript = await recordedRecognizer.transcribe(out.audio, {
            signal: scope.signal,
            onStatus() {
              checkingRecording = copy('Đang chấm phần bạn vừa đọc…', 'Checking what you just read…');
              renderParts();
            },
          });
          if (scope.signal.aborted) return;
        } catch {
          if (scope.signal.aborted) return;
          issue = copy('Chưa chấm được lần này. Bạn vẫn có thể nghe lại bản ghi rồi thử lại.', 'We could not score this try. You can still play back your recording and try again.');
        }
      }
      const result = transcript ? gradeShadowing(reference, transcript) : null;
      if (!result) {
        issue ||= copy('Chưa nghe được từ nào để chấm. Bạn có thể nghe lại bản ghi rồi thử lại.', 'We did not hear enough to score. Play back your recording and try again.');
        clearAuto();
      } else {
        scores[key] = result.score;
        try { localStorage.setItem(storageKey(), JSON.stringify(scores)); } catch {}
        if (auto && index < cues.length - 1) awaitingNext = true;
        else clearAuto();
      }
      saveTake(key, {result, text: transcript, issue, recordingUrl: out.audio.size ? URL.createObjectURL(out.audio) : ''});
    } catch {
      if (!scope.signal.aborted) { clearAuto(); issue = captureError('audio-capture'); }
    } finally {
      if (!scope.signal.aborted) {
        state = 'idle';
        checkingRecording = '';
        recording = null;
        captureScope = null;
        renderParts();
        show('.shadow-result')?.scrollIntoView({block: 'nearest'});
      }
    }
  }

  function action(target) {
    switch (target.dataset.shadow) {
      case 'load': loadPlayer(); break;
      case 'listen': listen(); break;
      case 'word':
        if (!awaitingNext) clearAuto();
        listen(cueWords[index][Number(target.dataset.index)].start);
        break;
      case 'record': if (state === 'recording') finishRecording(); else beginRecording(); break;
      case 'previous': clearAuto(); select(index - 1); break;
      case 'next':
      case 'continue': next(); break;
      case 'select': clearAuto(); select(Number(target.dataset.index)); break;
      case 'follow': setFollowSpeech(true); break;
      case 'translation': translation = !translation; target.setAttribute('aria-pressed', String(translation)); renderParts(); break;
      case 'clip':
      case 'whole':
        if (busy()) return;
        clearAuto();
        whole = target.dataset.shadow === 'whole';
        issue = '';
        renderParts();
        break;
      case 'auto':
        if (auto) {
          clearAuto();
          selectedCue = null;
          player.pauseVideo();
          if (state === 'starting') { captureScope?.abort(); captureScope = null; state = 'idle'; }
          if (state === 'recording') finishRecording();
        } else if (!busy() && ready && canRecordShadowing()) {
          auto = true;
          listen();
        }
        renderParts();
        break;
    }
  }

  function keyboard(event) {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('button,input,textarea,select,a,audio,[contenteditable],dialog')) return;
    const key = event.key.toLowerCase();
    if (key === 'm') { event.preventDefault(); if (state === 'recording') finishRecording(); else beginRecording(); }
    else if (key === ' ' && ready && !busy()) {
      event.preventDefault();
      clearAuto();
      if (playing) player.pauseVideo();
      else if (selectedCue) player.playVideo();
      else listen();
    }
    else if (!busy() && ['r', 'arrowleft', 'arrowright'].includes(key)) {
      event.preventDefault();
      if (key === 'r') listen();
      else if (key === 'arrowright') next();
      else { clearAuto(); select(index - 1); }
    }
  }

  function stop({keepTakes = false} = {}) {
    if (!shell) { host = null; return; }
    document.removeEventListener('keydown', keyboard);
    window.removeEventListener('pagehide', stop);
    clearAuto();
    clearTimeout(playerTimer);
    clearInterval(recordTimer);
    captureScope?.abort();
    recordedRecognizer.stop();
    captureScope = recording = null;
    state = 'idle';
    issue = '';
    checkingRecording = '';
    cancelAnimationFrame(animation);
    paintedLine = null;
    paintedWords = [];
    activeLine = activeWord = -1;
    followSpeech = true;
    clipFinished = false;
    transcript = '';
    if (!keepTakes) {
      for (const take of takes.values()) if (take.recordingUrl) URL.revokeObjectURL(take.recordingUrl);
      takes.clear();
    }
    player?.destroy?.();
    player = null;
    shell = host = null;
    ready = loadingPlayer = playing = playerError = false;
    selectedCue = null;
  }

  function selectLesson(id) {
    const next = shadowingLessons.find(item => item.id === id);
    if (next === lesson) return;
    stop();
    lesson = next;
    cues = lesson?.cues || [];
    cueWords = cues.map(timedWords);
    scores = lessonScores(lesson);
    index = 0;
    whole = false;
  }

  function routeLink(event) {
    const link = event.target.closest('[data-shadow-route]');
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onLessonChange(link.dataset.shadowRoute);
  }

  function mount(root) {
    const slot = root.querySelector('#shadowing-root');
    if (!slot || slot === host) return;
    stop({keepTakes: true});
    host = slot;
    if (!lesson) {
      host.innerHTML = libraryMarkup();
      host.firstElementChild.addEventListener('click', routeLink);
      return;
    }
    host.innerHTML = `<section class="shadowing" aria-labelledby="shadowing-title">
      <a class="shadow-back" href="${libraryUrl}" data-shadow-route="">
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m15 18-6-6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
        ${copy('Danh sách bài luyện', 'All lessons')}
      </a>
      <header class="shadow-heading"><div><h1 id="shadowing-title">${esc(copy(lesson.titleVi, lesson.titleEn))}</h1>
        <p lang="${getLanguage() === 'en' ? 'vi' : 'en'}">${esc(copy(lesson.titleEn, lesson.titleVi))}</p></div></header>
      <div class="shadow-grid">
        <div class="shadow-main">
          <section class="shadow-player" aria-label="${copy('Video mẫu', 'Sample video')}">
            <div class="shadow-media"><div class="shadow-video"></div><div class="shadow-load"><p class="shadow-load-text"></p>${button(copy('Mở video mẫu', 'Load sample video'), 'load', '', 'primary')}</div></div>
            <p class="shadow-video-caption" lang="en" hidden></p>
            <div class="shadow-video-tools"><label>${copy('Tốc độ', 'Speed')} <select class="shadow-speed" disabled><option value=".5">0.5×</option><option value=".75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option></select></label>
            <a class="shadow-source" href="${videoUrl()}" rel="noopener noreferrer" target="_blank">${copy('Video gốc trên YouTube', 'Original video on YouTube')}</a></div>
          </section>
          <section class="shadow-studio" aria-label="${copy('Phòng luyện nói', 'Speaking studio')}"></section>
        </div>
        <aside class="shadow-transcript" aria-label="${copy('Lời thoại mẫu', 'Sample dialogue')}">
          <header><div><h2>${copy('Lời thoại mẫu', 'Sample dialogue')}</h2><p class="shadow-progress"></p></div>
          <div class="shadow-transcript-actions">
            ${button(copy('Theo lời đọc', 'Follow along'), 'follow', 'hidden')}
            ${button(copy('Bản dịch', 'Translation'), 'translation', `aria-pressed="${translation}"`)}
          </div></header>
          <div class="shadow-sentences"></div>
        </aside>
      </div>
    </section>`;
    shell = host.firstElementChild;
    shell.addEventListener('click', routeLink);
    shell.addEventListener('click', event => {
      const target = event.target.closest('[data-shadow]');
      if (target && !target.disabled) action(target);
    });
    show('.shadow-speed').addEventListener('change', event => {
      playbackRate = Number(event.target.value);
      player?.setPlaybackRate?.(playbackRate);
    });
    const list = show('.shadow-sentences');
    const pauseFollow = () => { if (playing) setFollowSpeech(false); };
    list.addEventListener('wheel', pauseFollow, {passive: true});
    list.addEventListener('touchmove', pauseFollow, {passive: true});
    document.addEventListener('keydown', keyboard);
    window.addEventListener('pagehide', stop, {once: true});
    renderParts();
  }

  return {mount, stop, selectLesson, params(search) { if (lesson) search.set('lesson', lesson.id); }};
}
