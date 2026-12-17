import {getLanguage} from './language.mjs';
import {artworkImage} from './media.mjs';
import {matchScene, paintScene} from './picture-ui.mjs';
import {artwork} from './public-data.mjs';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const label = (vi, en) => getLanguage() === 'en' ? en : vi;
const skills = ['reading', 'listening'];
const skillName = skill => skill === 'reading'
  ? label('Đọc & Viết', 'Reading & Writing')
  : label('Nghe', 'Listening');

export function selectExamReview(exam, attempt, previous, action, value) {
  const state = previous?.attemptId === attempt.id ? previous : {
    attemptId: attempt.id, open: false, skill: 'reading', index: 0, picture: 'student',
  };
  switch (action) {
    case 'review-exam': return {...state, open: !state.open};
    case 'review-skill':
      return skills.includes(value) && value !== state.skill
        ? {...state, skill: value, index: 0, picture: 'student'} : state;
    case 'review-part': {
      const index = Number(value);
      return Number.isInteger(index) && exam[state.skill][index] && index !== state.index
        ? {...state, index, picture: 'student'} : state;
    }
    case 'review-picture':
      return ['student', 'expected'].includes(value) ? {...state, picture: value} : state;
    default: return state;
  }
}

function selectButton(action, value, title, selected) {
  return `<button type="button" class="btn exam-review-choice" data-action="${action}" data-value="${value}" id="${action}-${value}" aria-pressed="${selected}">${title}</button>`;
}

function audioPlayer(exam, index, attemptId) {
  const src = exam.audio?.[index];
  return src ? `<div class="exam-review-audio">
    <label for="exam-review-audio">${label('Audio của Part này', 'Audio for this part')}</label>
    <audio id="exam-review-audio" data-review-attempt="${esc(attemptId)}" controls preload="none" src="assets/${esc(src)}?v=${encodeURIComponent(exam.audioVersion || exam.version)}" aria-label="${label('Audio của Part này', 'Audio for this part')}"></audio>
  </div>` : `<p class="exam-review-note">${label('Audio của Part này đang chờ bổ sung.', 'Audio for this part is not available yet.')}</p>`;
}

function pictureAnswer(part, attempt, rows, state, matchingVersion) {
  const spec = part.interaction;
  const answers = attempt.answers?.[part.id] || {};
  const expected = {};
  if (matchingVersion) {
    for (const row of rows) {
      if (spec.type === 'match') expected[row.prompt] = row.expected;
      else if (row.expected?.target) {
        const {target, ...answer} = row.expected;
        expected[target] = {...expected[target], ...answer};
      }
    }
  }
  const showExpected = matchingVersion && state.picture === 'expected';
  const values = !matchingVersion ? {} : showExpected ? expected : answers;
  const viewLabel = !matchingVersion ? label('Tranh đề hiện hành', 'Current exam picture')
    : showExpected ? label('Đáp án trên tranh', 'Expected answers on the picture')
    : label('Bài làm trên tranh', 'Submitted answers on the picture');
  return `<div class="exam-review-picture">
    ${matchingVersion ? `<div class="exam-review-nav" role="group" aria-label="${label('Chọn nội dung trên tranh', 'Picture view')}">
      ${selectButton('review-picture', 'student', label('Bài đã làm', 'Submitted answers'), !showExpected)}
      ${selectButton('review-picture', 'expected', label('Đáp án', 'Expected answers'), showExpected)}
    </div>` : ''}
    ${spec.type === 'match' ? matchScene(part, values, '', {readOnlyLabel: viewLabel})
      : paintScene(part, values, {readOnlyLabel: viewLabel})}
  </div>`;
}

const locationLabels = {
  'on-table': ['Trên bàn', 'On the table'], 'under-table': ['Dưới bàn', 'Under the table'],
  'on-chair': ['Trên ghế', 'On the chair'], 'under-chair': ['Dưới ghế', 'Under the chair'],
  'in-box': ['Trong hộp', 'In the box'], 'next-tree': ['Cạnh cây', 'Next to the tree'],
};

function answerText(value, interaction) {
  if (typeof value === 'object' && value) {
    const place = locationLabels[value.target];
    const area = interaction?.regions?.findIndex(region => region.id === value.target) ?? -1;
    return [place ? label(...place) : area >= 0 ? label(`Vị trí ${area + 1}`, `Area ${area + 1}`) : value.target,
      value.color, value.word].filter(Boolean).join(' · ');
  }
  if (interaction?.type === 'match' && value) {
    const person = interaction.targets.findIndex(target => target.id === value);
    if (person >= 0) return label(`Nhân vật ${person + 1}`, `Person ${person + 1}`);
  }
  return value || label('Bỏ trống', 'Unanswered');
}

function answerReview(part, rows, matchingVersion) {
  return rows.map((row, index) => {
    const question = matchingVersion && part?.questions.find(item => item.id === row.id);
    const options = question?.choiceArts?.map((key, index) => {
      const letter = 'ABC'[index];
      return `<figure>${artworkImage(artwork[key], label(`Lựa chọn ${letter}`, `Option ${letter}`))}<figcaption>${letter}</figcaption></figure>`;
    }).join('');
    return `<li class="exam-review-item">
      <div class="exam-review-question"><h4 lang="en">${question?.number ?? index + 1}. ${esc(row.prompt)}</h4>
        <strong class="${row.correct ? 'correct-mark' : 'incorrect-mark'}">${row.correct ? label('✓ Đúng', '✓ Correct') : label('× Chưa đúng', '× Incorrect')}</strong>
      </div>
      ${options ? `<div class="exam-review-options">${options}</div>` : ''}
      <dl><div><dt>${label('Bài đã làm', 'Submitted answer')}</dt><dd>${esc(answerText(row.value, matchingVersion && part?.interaction))}</dd></div>
        <div><dt>${label('Đáp án', 'Expected answer')}</dt><dd>${esc(answerText(row.expected, matchingVersion && part?.interaction))}</dd></div></dl>
    </li>`;
  }).join('');
}

function writingReview(part, attempt) {
  return part.questions.map((question, index) => `<li class="exam-review-item">
    <h4 lang="en">${question.number ?? index + 1}. ${esc(question.prompt)}</h4>
    <dl><div><dt>${label('Bài viết đã nộp', 'Submitted writing')}</dt>
      <dd lang="en">${esc(answerText(attempt.writing?.[question.id]))}</dd></div></dl>
  </li>`).join('');
}

export function examReview(exam, attempt, previous, figure) {
  if (!attempt.submitted_at || !attempt.result) return '';
  const state = selectExamReview(exam, attempt, previous);
  const headline = label('Xem lại đề', 'Review the test');
  const heading = `<div class="exam-review-heading"><h2 id="exam-review-heading">${headline}</h2>
    <button type="button" class="btn" id="review-exam-toggle" data-action="review-exam" aria-expanded="${state.open}" aria-controls="exam-review-body">${state.open ? label('Thu gọn', 'Collapse') : label('Mở đề', 'Open test')}</button>
  </div>`;
  if (!state.open) return heading + '<div id="exam-review-body" hidden></div>';

  const parts = exam[state.skill];
  const part = parts[state.index];
  const matchingVersion = attempt.exam_version === exam.version;
  const saved = attempt.result.review ?? [];
  const rows = saved.filter(row => row.skill === state.skill && row.part === part.id);
  const unlisted = saved.filter(row => row.skill === state.skill && !parts.some(p => p.id === row.part));
  const hasFigure = part.images?.length || part.image || part.storyImages?.length || part.storyArts?.length
    || part.bank || part.questions.some(q => q.art);
  const visual = part.interaction ? pictureAnswer(part, attempt, rows, state, matchingVersion)
    : hasFigure ? figure(part, {index: state.index}) : '';
  const content = part.manual && matchingVersion ? writingReview(part, attempt) : answerReview(part, rows, matchingVersion);
  return heading + `<div id="exam-review-body">
    ${matchingVersion ? '' : `<p class="exam-review-note">${label('Đề và audio hiển thị là bản hiện hành. Kết quả và đáp án bên cạnh được lấy từ lượt đã nộp.', 'The test and audio show the current version. The answers and scores are from the submitted attempt.')}</p>`}
    <div class="exam-review-nav" role="group" aria-label="${label('Kỹ năng xem lại', 'Review skill')}">
      ${skills.map(skill => selectButton('review-skill', skill, skillName(skill), state.skill === skill)).join('')}
    </div>
    <div class="exam-review-nav" role="group" aria-label="${label('Chọn Part để xem lại', 'Review part')}">
      ${parts.map((p, index) => selectButton('review-part', index, `Part ${index + 1}${p.manual ? ' · Writing' : ''}`, state.index === index)).join('')}
    </div>
    <h3 id="exam-review-part-heading" tabindex="-1" lang="en">Part ${state.index + 1} · ${esc(part.title)}</h3>
    ${part.instruction ? `<p class="exam-review-instruction" lang="en">${esc(part.instruction)}</p>` : ''}
    ${part.context ? `<p class="exam-review-instruction" lang="en">${esc(part.context)}</p>` : ''}
    ${state.skill === 'listening' ? audioPlayer(exam, state.index, attempt.id) : ''}
    <div class="exam-review-layout${visual ? ' with-figure' : ''}">
      ${visual ? `<div class="exam-review-figure" lang="en">${visual}</div>` : ''}
      ${content ? `<ol class="exam-review-answers">${content}</ol>` : `<p class="exam-review-note">${label('Bài nộp chưa có chi tiết lưu cho Part này.', 'The submitted attempt has no saved detail for this part.')}</p>`}
    </div>
    ${unlisted.length ? `<details><summary>${label('Câu khác đã lưu', 'Other saved questions')}</summary><ol class="exam-review-answers">${answerReview(null, unlisted, false)}</ol></details>` : ''}
  </div>`;
}
