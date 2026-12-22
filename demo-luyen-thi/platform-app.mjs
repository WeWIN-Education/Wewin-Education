import {enhanceSelects,enhanceListSearch,mountStudentPicker,selectedStudents,setSelectedStudents} from './combobox.mjs';
import {displayCode,matchesSearch} from './search.mjs';
import {renderClassManagement,renderStudentAssignments,teacherForm,newClassForm,enrollForm,assignmentForm,assignmentExamField,assignmentReport,classDate,renameClassForm,moveStudentForm,removalConfirmation} from './assignments-ui.mjs';
import {createVocabUI} from './vocab.mjs';
import {createStorylandUI} from './storyland.mjs';
import {createShadowing} from './shadowing.mjs';
import {createGuestSessionGuard} from './guest-session.mjs';
import {t,ui,getLanguage,onLanguageChange,setLanguage} from './language.mjs';
import {renderScoreCards,renderLeaderboard} from './results-ui.mjs';
import {allExams,artwork} from './public-data.mjs';
import {libraryLayout,renderLibraryResults} from './library.mjs';
import {renderShell} from './learning-shell.mjs';
import {attemptCTA,dashboardOverview,uiIcon} from './learning-ui.mjs';
import {requireLeadAccess} from './lead-gate.mjs';
import {api} from './client-api.mjs';
import {installExamAnalytics} from './analytics.mjs';
import {matchScene,paintScene,pictureTools,bindPictureInteractions} from './picture-ui.mjs';
import {mediaImage,artworkImage} from './media.mjs';
import {examReview,selectExamReview} from './exam-review.mjs';

const root=document.querySelector('#app'),modal=document.querySelector('#modal'),audio=document.querySelector('#audio');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initial=new URLSearchParams(location.search);
const analytics = installExamAnalytics();
let lastRoute, replaceRoute = false;
let authBusy = false;
const vocab=createVocabUI({redraw:()=>{if(screen==='vocab')render();}});
let session={user:null,registered:false,databaseReady:false},exam=allExams.find(e=>e.id===initial.get('test'))||allExams[0];
let screen=initial.get('screen')||'dashboard',skill=initial.get('skill')==='listening'?'listening':'reading',partIndex=Math.max(0,Number(initial.get('part'))||0);
const storylandEditions = new Map(['storyland', 'storyland-robot'].map(edition => [edition, createStorylandUI({
 initialStoryId: screen === edition ? initial.get('story') || '' : '',
 redraw: () => { if (screen === edition) render(); },
 robot: edition === 'storyland-robot',
})]));
const shadowing = createShadowing({
 initialLesson: initial.get('lesson'),
 onLessonChange(lesson) {
  shadowing.selectLesson(lesson);
  navigate('shadowing');
 },
});
const isPublicLearningScreen = value => value === 'vocab' || value === 'shadowing' || storylandEditions.has(value);
let attempt=null,answers={},writing={},selectedName='',tool='colour',color='blue',wordArea='',undo=[],audioSource='',draftTimer=null,pendingDraft=null,category='all',query='',limit=6,boardLevel='starters',boardExam='starters-01',boardEntries=[],history=[],staff=null,staffStudent='',staffAttempts=[],selectedStaffAttempt=null,review=null,errorMessage='',busy=false,saveMessage=t('Saved on this device'),gatePromise,reviewTimer=null;
let historyAvailable=true,catalogSearchTimer=null;
let classAssignments=[],assignmentsAvailable=true,staffSection='classes';
let activityRequest=0,boardRequest=0;
let activities=[],activityStatus='all',activityStudent='',activityOffset=0,activityAvailable=true;
let examReviewSelection=null;
boardExam=allExams.find(e=>e.levelKey===boardLevel)?.id||allExams[0].id;
const byId=id=>document.getElementById(id);
const icons={arrow:ui`<path d="M5 12h14m-5-5 5 5-5 5"/>`,book:ui`<path d="M12 5v15M12 5C9 3 5 3 3 4v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-2-1-6-1-9 1Z"/>`,headphones:ui`<path d="M4 14v-3a8 8 0 0 1 16 0v3M4 12h3v8H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 1-2Zm16 0h-3v8h2a2 2 0 0 0 2-2v-4a2 2 0 0 0-1-2Z"/>`};
const icon=name=>ui`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name]||icons.arrow}</svg>`;
const currentPart=()=>exam[skill][Math.min(partIndex,exam[skill].length-1)];
const examLabel=e=>ui`${e.level}${e.difficulty?' · '+e.difficulty:''} · ${e.levelKey==='starters'?t('Test'):'Mock'} ${e.number}`;
const localKey=()=>ui`wewin-platform-${session.user?.id||session.guest?.id||'guest'}-${exam.id}-${exam.version}${attempt?.assignment_id?'-assignment-'+attempt.assignment_id:''}`;
const image=(src,alt='',cls='')=>mediaImage(src,alt,{className:cls});
const button=(label,action,cls='',extra='')=>ui`<button class="btn ${cls}" data-action="${action}" ${extra}>${t(label)}</button>`;
const announce=message=>{byId('announcer').textContent=message;};
function notify(error){errorMessage=t(error.message||String(error));const target=byId('screen-error');if(target){target.textContent=errorMessage;target.hidden=false;}announce(errorMessage);}
const footer=()=>ui`<footer class="site-footer"><span>© 2026 WeWIN Education</span><span>${screen==='storyland-robot'?'StoryLand Robot':screen==='storyland'?t('WEWIN STORYLAND · Truyện song ngữ Anh–Việt'):['exam','intro','result','board'].includes(screen)?t('WeWIN practice material · Not an official Cambridge exam'):t('Tài liệu luyện tập WeWIN · Không phải đề thi chính thức Cambridge')}</span></footer>`;
function catalogAction(e){return attemptCTA(e,history);}
function catalogResults(){return renderLibraryResults({category,query,limit,action:catalogAction,attempts:history});}
function render(){
 const storyland = storylandEditions.get(screen);
 const reviewPlayer=root.querySelector('#exam-review-audio');
 const focused=document.documentElement.dataset.input==='keyboard'&&root.contains(document.activeElement)?document.activeElement:null;
 const focusData=focused?.dataset&&(focused.dataset.action||focused.dataset.vocab)?{...focused.dataset}:null,focusId=focused?.id;
 document.body.dataset.screen=screen;document.documentElement.lang=getLanguage();
 const params=new URLSearchParams({screen});if(['intro','exam','result'].includes(screen)){params.set('test',exam.id);params.set('skill',skill);params.set('part',partIndex);if(attempt?.id)params.set('attempt',attempt.id);}if(screen==='staff'&&selectedStaffAttempt?.attempt?.id)params.set('attempt',selectedStaffAttempt.attempt.id);if(screen==='vocab')vocab.params(params);storyland?.params(params);if(screen==='shadowing')shadowing.params(params);
 const route = JSON.stringify([screen, screen==='intro'?exam.id:null, ['exam','result'].includes(screen)?attempt?.id:null, screen==='shadowing'?params.get('lesson'):null]);
 const url = '?'+params;
 if (!lastRoute || replaceRoute || route === lastRoute) window.history.replaceState(null, '', url);
 else window.history.pushState(null, '', url);
 lastRoute = route;
 replaceRoute = false;
 analytics.page(screen, route);
 const error=ui`<p id="screen-error" class="screen-error" role="alert" ${errorMessage?'':'hidden'}>${esc(errorMessage)}</p>`;
 const content=screen==='catalog'?error+libraryLayout({category,query,results:catalogResults(),attempts:history,user:session.user,available:historyAvailable}):ui`<div class="platform-shell">${error}${screen==='vocab'?vocab.render():screen==='shadowing'?'<div id="shadowing-root"></div>':storyland?storyland.render():screen==='assignments'?renderStudentAssignments({rows:classAssignments,exams:allExams,available:assignmentsAvailable}):screen==='intro'?introView():screen==='exam'?examView():screen==='result'?resultView():screen==='staff'?staffView():screen==='login'?loginView():dashboardView()}</div>`;
 root.innerHTML=renderShell({screen,category,session,exams:allExams,attempts:history,available:historyAvailable,content,footer:footer()});
 keepReviewPlayback(reviewPlayer);
 enhanceSelects(root);enhanceListSearch(root);storyland?.mount(root);
 if(screen==='shadowing')shadowing.mount(root);
 if(focusId){const control=byId(focusId);if(control?.classList?.contains('combo-input'))control.dataset.restoreFocus='true';control?.focus({preventScroll:true});}
 if(focusData)[...root.querySelectorAll('[data-action],[data-vocab]')].find(el=>Object.entries(focusData).every(([key,value])=>el.dataset[key]===value))?.focus({preventScroll:true});
 syncAudio();if(screen==='exam'&&currentPart().interaction)bindPictureInteractions(root,{part:currentPart(),selectName,connect,region:selectRegion});
 if(screen==='result'||screen==='board')renderBoardInto();
}
onLanguageChange(()=>{
 const fields=[...root.querySelectorAll('input:not(.combo-input),textarea,select')].map(el=>({id:el.id,name:el.name,value:el.value,checked:el.checked}));
 const openDetails=[...root.querySelectorAll('details')].map(el=>el.open);
 render();
 const updated=[...root.querySelectorAll('input:not(.combo-input),textarea,select')];
 fields.forEach((field,i)=>{const el=field.id?byId(field.id):updated[i];if(el&&el.name===field.name){el.value=field.value;if(typeof field.checked==='boolean')el.checked=field.checked;}});
 [...root.querySelectorAll('details')].forEach((el,i)=>{el.open=!!openDetails[i];});
 root.querySelector('[data-action="ui-language"]')?.focus({preventScroll:true});
});
const guestGuard=createGuestSessionGuard({request:resource=>api(resource,{...(resource==='touch-session'?{data:{}}:{}),signal:AbortSignal.timeout(15000)}),onUpdate:snapshot=>{session={...session,...snapshot};},onExpired:expireGuest});
function openGuestRegistration(){
 if(document.getElementById('lead-gate'))return;
 if(modal.open)modal.close();
 gatePromise=requireLeadAccess();
 gatePromise.then(async unlocked=>{if(unlocked===false||authBusy)return;session=await api('session');guestGuard.setSession(session);errorMessage='';await refreshHistory();render();}).catch(notify);
}
function expireGuest(reason){
 if(session.user||authBusy)return;
 persist();guestGuard.stop();clearTimeout(draftTimer);clearTimeout(reviewTimer);audio.pause();
 session={...session,user:null,registered:false,guest:null,accessType:'none',guestStatus:reason};history=[];
 if(modal.open)modal.close();if(isPublicLearningScreen(screen)){errorMessage='';render();return;}screen='login';
 errorMessage=t(reason==='expired'?'Your 24-hour guest access has expired. Please register again.':'Your guest session has expired. Sign in with your registered phone number.');
 render();
}
window.addEventListener('wewin-guest-expired',event=>expireGuest(event.detail?.reason||'idle_expired'));
for(const event of ['pointerdown','pointermove','keydown','input','wheel'])document.addEventListener(event,()=>guestGuard.noteActivity(),{passive:true});
window.addEventListener('focus',()=>guestGuard.check());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)guestGuard.check();});
function navigate(next,{replace=false}={}){replaceRoute=replace;clearTimeout(reviewTimer);if(next!=='vocab')vocab.stop();if(next!=='shadowing')shadowing.stop();if(next!==screen)storylandEditions.get(screen)?.stop();errorMessage='';screen=next;render();if(!session.registered&&!isPublicLearningScreen(next)&&next!=='login')openGuestRegistration();window.scrollTo({top:0,behavior:'instant'});if(document.documentElement.dataset.input==='keyboard')byId('main-content')?.focus({preventScroll:true});}
async function refreshAssignments(){if(!session.user){classAssignments=[];assignmentsAvailable=true;return;}try{classAssignments=(await api('assignments')).assignments;assignmentsAvailable=true;}catch{assignmentsAvailable=false;}}
async function refreshHistory(){if(!session.registered||session.user&&session.user.role!=='student'){history=[];historyAvailable=true;return;}try{history=(await api('history')).attempts;historyAvailable=true;}catch{historyAvailable=false;}await refreshAssignments();}
function introView(){const count=exam.reading.filter(p=>p.manual).length;return ui`<div class="intro-grid"><section class="intro-picture">${image(exam.cover,exam.title)}</section><section class="intro-copy"><div class="eyebrow">${examLabel(exam)}</div><h1>${esc(exam.title)}</h1><p>Practise Reading & Listening with pictures and audio.</p><div class="intro-stats"><div class="intro-stat">${icon('book')}<strong>Reading</strong><small>${exam.readingCount} automatically marked questions</small></div><div class="intro-stat">${icon('headphones')}<strong>Listening</strong><small>${exam.listeningCount} questions</small></div></div><div class="instructions"><p>You can pause and listen again.</p><p>${exam.levelKey==='ket'?'Reading & Writing: 60 minutes · Listening: approximately 30 minutes.':'Answer the questions, draw lines and colour in the picture.'}</p><p>Your first submitted attempt is used for the student leaderboard.</p>${count?ui`<p>Open writing is assessed separately. ${exam.writingAssessment==='teacher'?'Your two writing tasks are saved for teacher assessment.':session.user?.role==='student'?'You can get writing feedback after you submit.':'Please contact WeWIN to access automated writing feedback.'}</p>`:''}</div>${button(busy?t('Opening your attempt…'):t('Start practice'),'start','primary full',busy?'disabled':'')}<p class="small muted">${exam.levelKey==='ket'?'See your Reading & Listening practice score after submitting.':'See your score and shields after submitting your practice.'}</p></section></div>`;}
function art(spec,alt){return spec?artworkImage(spec,alt):'';}
function partInstruction(p){if(p.instruction)return p.instruction;if(skill==='listening')return ['Listen and draw lines. There is one example.','Listen and write one word or a number.','Listen and write a letter in each box.','Listen and choose the correct picture.','Listen, colour and write. There is one example.'][partIndex];return 'Read the instructions in the picture and answer the questions.';}
function figure(p,{index=partIndex}={}){
 if(p.interaction)return ui`<div class="picture-toolbar"><strong>${p.interaction.type==='match'?'Draw lines':'Colour & write'}</strong>${button('Zoom','zoom-picture','ghost')}</div>${p.interaction.type==='paint'?'<p id="picture-feedback" class="picture-current" role="status" hidden></p>':''}<div class="picture-stage">${p.interaction.type==='match'?matchScene(p,answers[p.id]||{},selectedName):paintScene(p,answers[p.id]||{})}</div>`;
 const context=p.contextTitle?ui`<div class="story-context"><strong>${esc(p.contextTitle)}</strong>${p.characters?.length?ui`<span>Characters: ${p.characters.map(esc).join(' · ')}</span>`:''}</div>`:'';
 if(p.storyImages?.length)return context+`<div class="story-pictures">${p.storyImages.map((src,i)=>ui`<button class="mover-page" data-action="zoom-page" data-image="${src}" aria-label="Enlarge the three story pictures">${image(src,'Story pictures 1, 2 and 3')}</button>`).join('')}</div>`;
 if(p.images?.length)return context+p.images.map((src,i)=>ui`<button class="mover-page" data-action="zoom-page" data-image="${src}" aria-label="Enlarge question page ${i+1}">${image(src,ui`Part ${index+1}, page ${i+1}`)}</button>`).join('');
 if(p.image)return image(p.image,'Picture for this part','question-picture');
 if(p.storyArts)return p.storyArts.map((spec,i)=>ui`<figure class="story-item"><figcaption>Picture ${i+1}</figcaption>${art(spec,ui`Picture ${i+1}`)}</figure>`).join('');
 if(p.bank)return ui`<h3>${esc(p.passageTitle||p.title)}</h3><p class="example">Example: ${esc(p.example||'')}</p><div class="word-bank">${p.bank.map(word=>ui`<span>${esc(word)}</span>`).join('')}</div>`;
 if(p.questions.some(q=>q.art))return ui`<div class="question-art-gallery">${p.questions.map((q,i)=>ui`<figure><figcaption>${i+1}</figcaption>${art(artwork[q.art],q.prompt)}</figure>`).join('')}</div>`;
 return ui`<div class="listening-guide">${icon('headphones')}<div><h3>Listen carefully</h3><p>The recording includes an example and two listenings.</p></div></div>${image('win.png','Win, your learning companion','mini-art')}`;
}
function question(q,i,p){const value=(p.manual?writing:answers)[q.id]||'';let field;
 if(q.choiceArts)field=ui`<div class="picture-options">${q.choiceArts.map((key,j)=>ui`<button class="picture-choice ${value==='ABC'[j]?'selected':''}" data-action="answer" data-question="${q.id}" data-value="${'ABC'[j]}" aria-label="Question ${i+1}, option ${'ABC'[j]}" aria-pressed="${value==='ABC'[j]}"><span class="option-art">${art(artwork[key],ui`Option ${'ABC'[j]}`)}</span><span>${'ABC'[j]}${value==='ABC'[j]?' ✓':''}</span></button>`).join('')}</div>`;
 else if(q.choices?.length||p.options?.length){const choices=q.choices||p.options.map(c=>({value:c[0],label:c[2]}));field=ui`<div class="choice-group mover-choices">${choices.map(c=>{const id=typeof c==='string'?c:c.value,label=typeof c==='string'?c:c.label;return ui`<button class="choice" data-action="answer" data-question="${q.id}" data-value="${esc(id)}" aria-pressed="${value===id}">${esc(label)}</button>`;}).join('')}</div>`;}
 else field=p.manual?ui`<textarea class="answer-input writing-answer" data-writing="${q.id}" id="answer-${q.id}" rows="${p.minWords||exam.levelKey==='flyers'?9:3}" maxlength="6000" aria-label="${esc(q.prompt)}" placeholder="Write your answer in English">${esc(value)}</textarea>${p.minWords||exam.levelKey==='flyers'?ui`<p class="word-count" id="words-${q.id}" data-min-words="${p.minWords||20}">${wordCount(value)} words · Write ${p.minWords||20} or more words</p>`:''}`:ui`<input class="answer-input" id="answer-${q.id}" data-question="${q.id}" type="text" maxlength="160" autocomplete="off" spellcheck="false" aria-label="${esc(q.prompt)}" placeholder="Write your answer" value="${esc(value)}">`;
 return ui`<div class="question-row"><div class="question-header"><span class="question-number">${q.number??i+1}</span><label for="answer-${q.id}" class="question-prompt">${esc(q.prompt)}</label></div>${field}</div>`;
}
const wordCount=value=>String(value).trim().split(/\s+/).filter(Boolean).length;
function audioPanel(){if(!exam.audio[partIndex])return ui`<div class="audio-panel" role="status">${icon('headphones')}<div class="audio-label"><strong>Listening · Part ${partIndex+1}</strong><span>${t('Audio Listening của đề này đang chờ bổ sung.')}</span></div></div>`;return ui`<div class="audio-panel"><button class="audio-button" data-action="play" id="audio-play" aria-label="${audio.paused?t('Play audio'):t('Pause audio')}">${audio.paused?'▶':'❚❚'}</button><div class="audio-label"><strong>Listening · Part ${partIndex+1}</strong><span>Listen and answer the questions</span></div><div class="audio-track"><input type="range" id="audio-seek" min="0" max="1" value="0" step=".1" aria-label="Seek audio"><span class="audio-time" id="audio-time">00:00 / --:--</span></div>${button(t('Listen from the start'),'restart-audio','ghost')}<span class="audio-error" id="audio-error" role="alert" hidden></span></div>`;}
const exerciseSkills=['reading','listening'];
const exerciseCopy=(vi,en)=>getLanguage()==='en'?en:vi;
const exerciseSkillLabel=id=>id==='listening'?t('Listening'):t('Reading & Writing');
const otherExerciseSkill=()=>skill==='reading'?'listening':'reading';
const continueSkillLabel=id=>id==='listening'?exerciseCopy('Sang phần Nghe','Go to Listening'):exerciseCopy('Sang phần Đọc & Viết','Go to Reading & Writing');

function exercisePartProgress(part){
 const interaction=part.interaction;
 const areas=answers[part.id]||{};
 const filled=value=>typeof value==='string'&&value.trim().length>0;
 if(interaction?.type==='match'){
  const names=interaction.names.filter(name=>name.id!==interaction.example.name);
  const targets=new Set(interaction.targets.filter(target=>target.id!==interaction.example.target).map(target=>target.id));
  return {answered:new Set(names.map(name=>areas[name.id]).filter(id=>targets.has(id))).size,total: Math.min(5,names.length)};
 }
 if(interaction?.type==='paint'){
  const responses=interaction.regions.map(region=>areas[region.id]);
  const painted=responses.filter(value=>filled(value?.color)).length;
  const written=responses.filter(value=>filled(value?.word)).length;
  return {
   answered:Math.min(painted,interaction.paintCount)+Math.min(written,interaction.writeCount),
   total:interaction.paintCount+interaction.writeCount
  };
 }
 const values=part.manual?writing:answers;
 return {answered:part.questions.filter(q=>filled(values[q.id])).length,total:part.questions.length};
}

function exerciseProgress(id){
 let answered=0,total=0,firstIncomplete=-1;
 exam[id].forEach((part,index)=>{
  const counts=exercisePartProgress(part);
  answered+=counts.answered;
  total+=counts.total;
  if(firstIncomplete<0&&counts.answered<counts.total)firstIncomplete=index;
 });
 return {id,answered,total,remaining:total-answered,firstIncomplete};
}

function skillProgressLabel(progress){
 const count=progress.answered+'/'+progress.total;
 if(progress.answered===0)return count+' · '+exerciseCopy('Chưa bắt đầu','Not started');
 if(progress.remaining===0)return count+' · '+exerciseCopy('Đã hoàn thành','Complete');
 return count+' '+exerciseCopy('câu đã làm','answered');
}

function renderExerciseSkills(){
 return ui`<div class="skill-tabs exam-skill-tabs" role="group" aria-label="${exerciseCopy('Kỹ năng luyện tập','Practice skills')}">${exerciseSkills.map(id=>{
  const progress=exerciseProgress(id);
  return ui`<button type="button" class="skill-tab ${skill===id?'active':''}" data-action="skill" data-value="${id}" aria-pressed="${skill===id}">${icon(id==='listening'?'headphones':'book')}<span class="exam-skill-label"><strong>${exerciseSkillLabel(id)}</strong><span id="skill-progress-${id}" data-skill-progress="${id}">${skillProgressLabel(progress)}</span></span></button>`;
 }).join('')}</div>`;
}

function exerciseNextLabel(){
 if(partIndex<exam[skill].length-1)return t('Next part');
 const other=otherExerciseSkill();
 return exerciseProgress(other).remaining?continueSkillLabel(other):t('Submit practice');
}

function updateExerciseProgress(){
 if(screen!=='exam')return;
 for(const id of exerciseSkills){
  const progress=byId('skill-progress-'+id);
  if(progress)progress.textContent=skillProgressLabel(exerciseProgress(id));
 }
 const next=byId('exercise-next');
 if(next)next.textContent=exerciseNextLabel();
}

function changeExercisePart(nextSkill,nextPart){
 skill=nextSkill;
 partIndex=nextPart;
 selectedName='';
 wordArea='';
 undo=[];
 render();
 window.scrollTo({top:0,behavior:'instant'});
 byId('exercise-part-title')?.focus({preventScroll:true});
}

function goToIncompleteSkill(id){
 changeExercisePart(id,Math.max(0,exerciseProgress(id).firstIncomplete));
}
function examView(){const p=currentPart();const assigned=classAssignments.find(a=>a.id===attempt?.assignment_id);const areas=answers[p.id]||{};return `${assigned?`<aside class="assigned-exam-note"><strong>Class assignment · ${esc(assigned.class_name)}</strong><span>Due: ${classDate(assigned.due_at)} (GMT+7)</span></aside>`:''}`+ui`<div class="exam-top"><div><div class="eyebrow">${examLabel(exam)}</div><h1>${esc(exam.title)}</h1></div><span class="save-status" id="save-status">${esc(t(saveMessage))}</span></div>${renderExerciseSkills()}<div class="part-toolbar"><div class="part-tabs" role="group" aria-label="Parts">${exam[skill].map((p,i)=>ui`<button class="part-tab ${i===partIndex?'active':''}" data-action="part" data-value="${i}" aria-pressed="${i===partIndex}">Part ${i+1}${p.manual?' · Writing':''}</button>`).join('')}</div>${button(t('Submit practice'),'submit','exam-submit')}</div><div class="part-title"><div><h2 id="exercise-part-title" tabindex="-1">Part ${partIndex+1} · ${esc(p.title)}</h2><p>${esc(partInstruction(p))}</p>${p.context?ui`<p class="part-context">${esc(p.context)}</p>`:''}</div></div>${skill==='listening'?audioPanel():''}${p.manual?ui`<p class="writing-note">This writing task is assessed separately from Reading & Listening.</p>`:''}<div class="exercise-grid ${p.interaction?'picture-exercise':''}"><section class="figure-panel" lang="en">${figure(p)}</section><section class="question-panel" lang="en">${p.interaction?pictureTools(p,{selectedName,tool,color,wordArea,areas,canUndo:undo.length>0}):ui`<div class="answer-heading"><strong>Your answers</strong><span class="small muted">Follow the question numbers</span></div>${p.questions.map((q,i)=>question(q,i,p)).join('')}`}</section></div><div class="exercise-footer">${button(t('Previous part'),'previous','',partIndex===0?'disabled':'')}<span class="small muted">Your answers are saved automatically.</span>${button(exerciseNextLabel(),'next','primary','id="exercise-next"')}</div>`;}
function submittedExamReview(e,a){
 if(!a?.submitted_at||!a.result)return '';
 return '<section id="exam-review" class="answer-review exam-review" aria-labelledby="exam-review-heading">'+examReview(e,a,examReviewSelection,figure)+'</section>';
}
function keepReviewPlayback(current){
 if(!current)return;
 const next=root.querySelector('#exam-review-audio');
 if(next&&next.dataset.reviewAttempt===current.dataset.reviewAttempt&&next.getAttribute('src')===current.getAttribute('src')){
  current.setAttribute('aria-label',next.getAttribute('aria-label'));
  next.replaceWith(current);
 }else current.pause();
}
function handleExamReview(action,value){
 const examAttempt=screen==='result'?attempt:screen==='staff'?selectedStaffAttempt?.attempt:null;
 const reviewExam=examAttempt&&allExams.find(e=>e.id===examAttempt.exam_id);
 const container=byId('exam-review');
 if(!examAttempt?.submitted_at||!examAttempt.result||!reviewExam||!container)return;
 examReviewSelection=selectExamReview(reviewExam,examAttempt,examReviewSelection,action,value);
 const player=container.querySelector('#exam-review-audio');
 container.innerHTML=examReview(reviewExam,examAttempt,examReviewSelection,figure);
 keepReviewPlayback(player);
 const focusId=action==='review-exam'
   ? examReviewSelection.open?'exam-review-part-heading':'review-exam-toggle'
   : action+'-'+value;
 byId(focusId)?.focus({preventScroll:action!=='review-exam'||!examReviewSelection.open});
}
const scoreCards=renderScoreCards;
function feedbackView(r){if(!r)return ui`<p class="muted">Your writing feedback will appear here.</p>`;const v=r.teacher_override||r.original;if(!v)return ui`<p class="muted">${r.status==='failed'?'Writing feedback is not available yet. Your writing is saved. Try again later.':'Preparing your writing feedback…'}</p>`;return ui`<div class="ai-feedback"><div class="ai-feedback-heading"><h3>Writing feedback</h3><span>${r.teacher_override?'Teacher reviewed':'Automated writing feedback'} · ${v.score}/${v.maxScore}</span></div><section><h4>1. Mức độ hoàn thành</h4><p>${esc(v.completion)}</p></section><section><h4>2. Ngữ pháp & chính tả</h4>${v.corrections.length?v.corrections.map(c=>ui`<div class="correction"><p><span>Bé viết:</span> ${esc(c.original)}</p><p><span>Gợi ý sửa:</span> ${esc(c.corrected)}</p><p>${esc(c.explanation)}</p></div>`).join(''):ui`<p>Không có lỗi cụ thể cần sửa trong phần nhận xét này.</p>`}</section><section><h4>3. Từ vựng</h4>${v.vocabulary.map(x=>ui`<p>${esc(x)}</p>`).join('')}</section><section><h4>4. Điểm luyện tập</h4><p>${v.score}/${v.maxScore} · Đây là nhận xét luyện tập, không phải điểm Cambridge chính thức.</p></section><details><summary>5. Bài viết tham khảo</summary><p class="sample-writing">${esc(v.sample||'Bé hãy hoàn thành bài trước để nhận ví dụ tham khảo.')}</p></details></div>`;}
function writingView(){if(exam.writingAssessment==='teacher')return ui`<section class="writing-result"><h2>Writing · Teacher assessment</h2>${exam.reading.filter(p=>p.manual).map(p=>ui`<div class="submitted-writing"><h3>${esc(p.title)}</h3>${p.questions.map(q=>ui`<p>${esc(attempt.writing?.[q.id]||'Not answered')}</p>`).join('')}</div>`).join('')}<p>Your writing has been saved for your teacher. It is separate from your Reading & Listening score.</p></section>`;const p=exam.reading.find(p=>p.manual);if(!p)return '';const guest=!session.user||session.user.role!=='student';return ui`<section class="writing-result"><h2>Writing · ${esc(p.title)}</h2>${p.questions.map(q=>ui`<div class="submitted-writing"><h3>${esc(q.prompt)}</h3><p>${esc(attempt.writing?.[q.id]||'Not answered')}</p></div>`).join('')}${guest?ui`<div class="writing-access"><strong>Please contact WeWIN to use automated writing feedback.</strong><p>Vui lòng liên hệ WeWIN để sử dụng tính năng này.</p><a class="btn" href="https://wewin.edu.vn/" target="_blank" rel="noopener">Contact WeWIN</a></div>`:ui`<div id="ai-feedback">${feedbackView(review)}</div>${button(review?.status===t('completed')?'View saved feedback':review?.status==='processing'?'Checking writing…':'Assess my writing','assess-writing','',review?.status==='processing'?'disabled':'')}`}</section>`;}
function resultView(){const result=attempt?.result;if(!result)return ui`<p>Your result is not available yet.</p>`;return ui`<div class="result-heading"><div class="eyebrow">${examLabel(exam)} · ${exam.title}</div><h1>${session.user?esc(session.user.nickname)+', '+t('here are your results.'):t('Here are your results.')}</h1><p class="result-submitted">${uiIcon('check')} Practice complete · ${formatDate(attempt.submitted_at)}</p></div>${scoreCards(result,exam.levelKey)}${submittedExamReview(exam,attempt)}<p class="result-note">${exam.levelKey==='ket'?'Practice score based on Reading & Listening. Writing and Speaking are assessed separately by a teacher.':'Shields are based on automatically marked answers. Open writing is assessed separately.'}</p><div class="result-actions">${button(t('Choose another test'),'catalog')}${button(t('Practise again'),'retry','primary')}</div>${writingView()}<section class="leaderboard-section"><h2>Leaderboard · ${exam.level}</h2><p class="muted">First submitted attempt for this test. Registered students only.</p><div id="board-results">Loading leaderboard…</div></section>`;}
function boardControls(){return ui`<div class="board-controls"><label>Level<select id="board-level">${[['starters','Pre A1 Starters'],['movers','A1 Movers'],['flyers','A2 Flyers'],['ket','A2 Key (KET)']].map(([id,title])=>ui`<option value="${id}" ${boardLevel===id?'selected':''}>${t(title)}</option>`).join('')}</select></label><label>Test<select id="board-exam">${allExams.filter(e=>e.levelKey===boardLevel).map(e=>ui`<option value="${e.id}" ${boardExam===e.id?'selected':''}>${e.levelKey==='starters'?t('Test'):'Mock'} ${e.number} · ${esc(e.title)}</option>`).join('')}</select></label></div>`;}
function historyTable(items,staffMode=false){return items.length?ui`<div class="attempt-list">${items.map(a=>{const e=allExams.find(e=>e.id===a.exam_id);return ui`<article class="attempt-row"><span class="attempt-state-icon ${a.submitted_at?'tone-mint':'tone-blue'}">${uiIcon(a.submitted_at?'check':'clock')}</span><div class="attempt-row-copy"><span class="page-overline">${esc(e?.level||'Cambridge')} · ${esc(e?.number||'')}</span><h3>${esc(e?.title||a.exam_id)}</h3><p>${a.submitted_at?t('Đã nộp bài'):t('Đang làm')} · ${formatDate(a.submitted_at||a.created_at)}</p></div>${a.result?ui`<div class="attempt-score"><strong>${Number(a.result.total)}<small>/100</small></strong><span>R ${a.result.reading.score}/50 · L ${a.result.listening.score}/50</span></div>`:ui`<span class="draft-badge">Bài nháp</span>`}${button((a.submitted_at?t('Xem kết quả'):t('Tiếp tục'))+' '+uiIcon('arrow'),staffMode?'staff-attempt':'load-attempt','ghost',ui`data-id="${esc(a.id)}" ${!e?'disabled':''}`)}</article>`;}).join('')}</div>`:ui`<div class="history-empty">${uiIcon('book')}<h3>Hành trình bắt đầu từ bài đầu tiên</h3><p>${session.registered?t('Chọn một đề phù hợp. Bài đang làm và kết quả sẽ được lưu tại đây.'):'Điền thông tin phụ huynh hoặc đăng nhập để bắt đầu luyện tập.'}</p>${button(t('Khám phá đề luyện')+' '+uiIcon('arrow'),'catalog','primary')}</div>`;}
const formatDate=value=>value?new Date(value).toLocaleString(getLanguage()==='en'?'en-GB':'vi-VN',{timeZone:'Asia/Bangkok',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'—';
function dashboardView(){if(screen==='history')return ui`<div class="page-heading"><div><p class="page-overline">Bài làm của bạn</p><h1>Kết quả luyện thi</h1><p>Xem điểm, đọc lại đáp án và tiếp tục các bài đang làm.</p></div>${button(t('Làm mới'),'refresh-history','ghost')}</div><section class="attempt-history">${historyAvailable?historyTable(history):ui`<p class="empty-copy">Chưa tải được bài làm. Vui lòng thử làm mới.</p>`}</section>`;if(screen!=='board')return (session.user?.role==='student'?renderStudentAssignments({rows:classAssignments,exams:allExams,available:assignmentsAvailable,compact:true}):'')+dashboardOverview({exams:allExams,attempts:history,user:session.user,available:historyAvailable,historyHTML:historyTable(history)});return ui`<div class="page-heading"><div><p class="page-overline">WeWIN Cambridge</p><h1>Student leaderboard</h1><p>Compare first submitted attempts on the same practice test.</p></div><span class="workspace-label">${uiIcon('trophy')} Reading & Listening</span></div><section class="leaderboard-section board-panel"><div class="section-heading"><h2>First-attempt leaderboard</h2><span class="board-fairness">${uiIcon('shield')} First attempt only</span></div>${boardControls()}<div id="board-results" aria-live="polite">Loading leaderboard…</div><p class="result-note">Highest total score first. Equal scores share the same rank. Open writing is assessed separately.</p></section>`;}
function renderBoardInto(){const target=byId('board-results');if(target)target.innerHTML=renderLeaderboard(boardEntries,screen==='result'?exam.levelKey:boardLevel);}
async function loadBoard(){const request=++boardRequest;const target=byId('board-results');if(target)target.textContent=t('Loading leaderboard…');try{const result=await api('leaderboard',{exam:screen==='result'?exam.id:boardExam});if(request!==boardRequest)return;boardEntries=result.entries;}catch{if(request!==boardRequest)return;boardEntries=null;}renderBoardInto();}
function loginView(){const en=getLanguage()==='en';return ui`<div class="login-panel"><h1>${en?t('Sign in to WeWIN'):t('Đăng nhập WeWIN')}</h1><p>${en?'Use the account provided by WeWIN. Guests can continue with parent registration.':t('Tài khoản do Admin WeWIN cấp. Guest có thể tiếp tục điền form phụ huynh.')}</p><p class="guest-login-hint">${t('Khách dùng số điện thoại đã đăng ký và mật khẩu 123. Quyền làm bài hết hạn sau 24 giờ; không hoạt động 3 giờ sẽ cần đăng nhập lại.')}</p><form id="login-form"><label>${t('Tên đăng nhập hoặc SĐT khách')}<input name="username" autocomplete="username" required maxlength="80"></label><label>${en?t('Password'):t('Mật khẩu')}<input type="password" name="password" autocomplete="current-password" required maxlength="128"></label><p class="form-error" role="alert"></p><button class="btn primary" type="submit">${en?t('Sign in'):t('Đăng nhập')}</button></form>${button(t('Đăng ký quyền khách 24 giờ'),'guest-register','text-button')}</div>`;}
function openClassModal(html,cls=''){openModal(`<div class="classwork-dialog-close">${button(getLanguage()==='en'?'Close':'Đóng','close-modal','ghost')}</div>`+html,'classwork-dialog '+cls);}
function openModal(html,cls=''){modal.className=cls;modal.innerHTML=html;const heading=modal.querySelector('h2');if(heading)heading.id='modal-title';if(!modal.open)modal.showModal();enhanceSelects(modal);}
function showLogin(){if(authBusy)return;const en=getLanguage()==='en';openModal(ui`<div class="zoom-header"><h2>${en?t('Sign in to WeWIN'):t('Đăng nhập WeWIN')}</h2>${button(en?t('Close'):t('Đóng'),'close-modal','ghost')}</div>${loginView()}`);modal.querySelector('[name="username"]')?.focus();}
function showPassword(){openModal(ui`<h2>Change your temporary password</h2><p>Choose a password of at least 3 characters before using your account.</p><form id="password-form"><label>Current password<input type="password" name="currentPassword" autocomplete="current-password" required></label><label>New password<input type="password" name="password" autocomplete="new-password" minlength="3" maxlength="128" required></label><p class="form-error" role="alert"></p><button class="btn primary" type="submit">Save new password</button></form>`);}
async function loadActivity(){const request=++activityRequest;try{const result=await api('activity',{student:activityStudent,status:activityStatus,offset:activityOffset});if(request!==activityRequest)return false;activities=result.activities;activityAvailable=true;}catch{if(request!==activityRequest)return false;activityAvailable=false;}return true;}
function activityView(){return ui`<section id="staff-activity" class="management-block"><div class="section-heading"><div><p class="page-overline">Theo dõi luyện thi</p><h2>Nhật ký bài làm</h2></div>${button(t('Làm mới'),'refresh-activity','ghost')}</div><p class="activity-caption">${session.user?.role==='admin'?t('Bài làm của học viên và khách đã đăng ký.'):t('Bài làm của học sinh trong các lớp bạn được phân công.')} Giờ bắt đầu và nộp bài theo giờ Việt Nam.</p><div class="activity-filters"><label>Học viên<select id="activity-student"><option value="">Tất cả học viên</option>${(staff?.users||[]).filter(u=>u.role==='student').map(u=>ui`<option value="${u.id}" ${activityStudent===u.id?'selected':''}>${esc(u.nickname)} · ${esc(displayCode(u.username))}</option>`).join('')}</select></label><label>Trạng thái<select id="activity-status"><option value="all" ${activityStatus==='all'?'selected':''}>Tất cả bài làm</option><option value="draft" ${activityStatus==='draft'?'selected':''}>Đang làm</option><option value="submitted" ${activityStatus==='submitted'?'selected':''}>Đã nộp</option></select></label></div><div id="activity-results">${activityResults()}</div></section>`;}
function activityResults(){if(!activityAvailable)return ui`<p class="empty-copy" role="status">Chưa tải được nhật ký. Vui lòng thử làm mới.</p>`;return activities.length?ui`<div class="table-scroll"><table class="results-table activity-table"><caption class="sr-only">Nhật ký bài làm · ${activityOffset+1} đến ${activityOffset+activities.length}</caption><thead><tr><th scope="col">Thời gian</th><th scope="col">Học viên</th><th scope="col">Bài luyện</th><th scope="col">Trạng thái</th><th scope="col">Điểm</th><th scope="col">Chi tiết</th></tr></thead><tbody>${activities.map(a=>{const e=allExams.find(e=>e.id===a.exam_id);return ui`<tr><td>${formatDate(a.created_at)}<small>Bắt đầu${a.submitted_at?'<br>Nộp: '+formatDate(a.submitted_at):''}</small></td><td><strong>${esc(a.nickname||t('Khách đã đăng ký'))}</strong><small>${esc(displayCode(a.username)||t('Guest'))} · ${a.owner_kind==='guest'?t('Khách'):a.role==='student'?t('Học viên'):esc(a.role||'')}</small></td><td>${esc(e?.title||a.exam_id)}<small>${esc(e?.level||'')} · ${esc(e?.number||'')}</small></td><td><span class="activity-status ${a.submitted_at?'submitted':''}">${a.submitted_at?t('Đã nộp bài'):t('Đang làm bài')}</span></td><td>${a.total_score!==null?ui`<strong>`+Number(a.total_score)+'</strong>/100':'—'}</td><td>${button((a.submitted_at?t('Xem kết quả'):t('Xem bài'))+' '+uiIcon('arrow'),'staff-attempt','ghost',ui`data-id="${esc(a.id)}" ${!e?'disabled':''}`)}</td></tr>`;}).join('')}</tbody></table></div><div class="activity-pagination">${button(t('Trang trước'),'activity-previous','ghost',activityOffset===0?'disabled':'')}<span class="small muted">${activityOffset+1}–${activityOffset+activities.length}</span>${button(t('Trang sau'),'activity-next','ghost',activities.length<50?'disabled':'')}</div>`:ui`<div class="history-empty">${uiIcon('file')}<h3>Chưa có bài làm phù hợp</h3><p>Nhật ký sẽ cập nhật khi học viên bắt đầu hoặc nộp bài.</p>${activityOffset>0?button(t('Trang trước'),'activity-previous'): ''}</div>`;}
function staffView(){const focus=selectedStaffAttempt?staffAttemptView()+ui`<p class="activity-caption">${button(t('← Nhật ký bài làm'),'clear-staff-attempt','ghost')}</p>`:'';return focus+`<div class="staff-section-tabs" role="group" aria-label="${getLanguage()==='en'?'Management sections':'Mục quản lý'}">${button(getLanguage()==='en'?'Classes & assignments':'Lớp học & giao bài','staff-section',staffSection==='classes'?'primary':'',`data-value="classes" aria-pressed="${staffSection==='classes'}"`)}${button(getLanguage()==='en'?'Activity & accounts':'Nhật ký & tài khoản','staff-section',staffSection==='activity'?'primary':'',`data-value="activity" aria-pressed="${staffSection==='activity'}"`)}</div>`+(staffSection==='classes'?renderClassManagement({staff,user:session.user,assignments:classAssignments,available:assignmentsAvailable,exams:allExams}):activityView()+staffManagementView());}
async function openStaffAttempt(attemptId,{scroll=true}={}){if(!attemptId)return false;try{selectedStaffAttempt=await api('attempt',{id:attemptId});staffSection='activity';screen='staff';render();if(scroll)queueMicrotask(()=>document.querySelector('.staff-attempt')?.scrollIntoView({block:'start'}));return true;}catch{selectedStaffAttempt=null;return false;}}
async function afterLogin(identity){
 let verified;
 for(const delay of [0,120,250]){
  if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
  const next=await api('session');
  const matches=identity.user
   ? next.user?.id===identity.user.id&&Boolean(next.user.mustChangePassword)===Boolean(identity.user.mustChangePassword)
   : Boolean(identity.guest&&identity.guest.id===next.guest?.id);
  if(next.registered&&matches){verified=next;break;}
 }
 if(!verified)throw new Error(t('We could not confirm your sign-in. Please try again.'));
 session=verified;
 errorMessage='';
 window.dispatchEvent(new CustomEvent('wewin-authenticated',{detail:{registered:true}}));
 if(session.user?.mustChangePassword)return showPassword();
 if(modal.open)modal.close();
 if(session.user?.role==='student'||session.guest){await refreshHistory();navigate('dashboard');}
 else if(['teacher','admin'].includes(session.user?.role)){
  const pendingAttempt=new URLSearchParams(location.search).get('attempt');
  staffSection=pendingAttempt?'activity':'classes';
  await loadStaff();
  if(pendingAttempt&&screen==='staff')await openStaffAttempt(pendingAttempt);
 }
}
async function submitAuth(resource,data){
 if(authBusy)return;
 authBusy=true;
 guestGuard.stop();
 try{await afterLogin(await api(resource,{data}));}
 finally{authBusy=false;guestGuard.setSession(session);}
}
async function signOut(){
 if(authBusy)return;
 authBusy=true;
 guestGuard.stop();
 try{
  await api('logout',{data:{}});
  session={...session,user:null,guest:null,registered:false,accessType:'none',guestStatus:null};
  attempt=null;answers={};writing={};history=[];classAssignments=[];staff=null;selectedStaffAttempt=null;review=null;boardEntries=[];
  navigate(isPublicLearningScreen(screen)?screen:'catalog');
 } finally{authBusy=false;guestGuard.setSession(session);}
}
async function loadStaff(){try{staff=await api('staff');await Promise.all([loadActivity(),refreshAssignments()]);navigate('staff');}catch(e){notify(e);}}
function staffManagementView(){if(!staff)return ui`<p>Đang tải dữ liệu quản lý…</p>`;const admin=session.user.role==='admin';const lockedStudents=admin?staff.users.filter(u=>u.role==='student'&&!u.active).length:0;return ui`<div class="dashboard-heading"><div class="eyebrow">WeWIN · ${admin?'Admin':t('Giáo viên')}</div><h1>${admin?t('Quản lý học tập'):t('Lớp học của tôi')}</h1><p>Chỉ giáo viên được phân công mới xem và nhận xét bài của học sinh trong lớp.</p></div>${admin?ui`<details class="management-block"><summary>Tạo tài khoản</summary><form id="create-user-form" class="management-form"><label>Tên đăng nhập<input name="username" required pattern="[a-zA-Z0-9._-]{3,80}" autocomplete="off"></label><label>Tên / biệt danh công khai<input name="nickname" maxlength="60" required></label><label>Vai trò<select name="role"><option value="student">Học sinh</option><option value="teacher">Giáo viên</option><option value="admin">Admin</option></select></label><label>Mật khẩu (mặc định 123)<input name="password" type="password" value="123" minlength="3" maxlength="128" required autocomplete="new-password"></label><p class="form-error" role="alert"></p><button class="btn primary">Tạo tài khoản</button></form></details><details class="management-block"><summary>Lượt nhận xét bài viết</summary><form id="settings-form" class="management-form"><label>Lượt nhận xét bài viết mỗi ngày cho mỗi học viên<input name="dailyAiLimit" type="number" min="1" max="100" value="${staff.dailyAiLimit}" required></label><p class="form-error" role="alert"></p><button class="btn">Lưu hạn mức</button></form></details><details class="management-block"><summary>Đồng bộ Google Sheets · Tự động khóa tài khoản (${staff.rosterSyncAutoLock?'Đang bật':'Đang tắt'})</summary><form id="sync-lock-form" class="management-form"><label>Khi học viên không còn trên Google Sheet<select name="rosterSyncAutoLock"><option value="false" ${!staff.rosterSyncAutoLock?'selected':''}>Không khóa — giữ tài khoản học viên hoạt động</option><option value="true" ${staff.rosterSyncAutoLock?'selected':''}>Tự động khóa tài khoản học viên</option></select></label><p class="classwork-footnote">Dù tắt khóa tài khoản, học viên không còn trong lớp vẫn được gỡ khỏi danh sách lớp học để khớp Google Sheet.</p><p class="form-error" role="alert"></p><button class="btn">Lưu cài đặt</button></form></details>`:''}<section class="management-block"><div class="section-heading"><h2>${admin?t('Tài khoản'):'Học sinh trong lớp'}</h2>${lockedStudents?button(`Mở khóa tất cả học viên đang khóa (${lockedStudents})`,'unlock-students','ghost'):''}</div><div class="classwork-search"><label for="staff-user-search">${getLanguage()==='en'?'Find learners or accounts':'Tìm học viên hoặc tài khoản'}</label><input type="search" id="staff-user-search" data-list-filter=".staff-user-row" placeholder="${getLanguage()==='en'?'Name or code…':'Họ tên không dấu hoặc mã…'}"><span id="staff-user-search-status" role="status"></span></div>${staff.users.length?ui`<div class="table-scroll"><table class="results-table"><thead><tr><th>Biệt danh</th><th>Tài khoản</th><th>Vai trò</th><th>Trạng thái</th><th></th></tr></thead><tbody>${staff.users.map(u=>ui`<tr class="staff-user-row" data-search="${esc(u.nickname+' '+u.username)}"><td>${esc(u.nickname)}</td><td>${esc(displayCode(u.username))}</td><td>${({student:t('Học sinh'),teacher:t('Giáo viên'),admin:t('Quản trị viên')})[u.role]||esc(u.role)}</td><td>${u.active?t('Hoạt động'):t('Đã khóa')}</td><td>${u.role==='student'?button(t('Xem bài'),'staff-history','ghost',ui`data-id="${u.id}"`):''}${admin?button(t('Sửa'),'edit-user','ghost',ui`data-id="${u.id}"`):''}</td></tr>`).join('')}</tbody></table></div>`:ui`<p class="empty-copy">Chưa có học sinh được phân công.</p>`}</section>${staffStudent?ui`<section class="management-block"><h2>Bài làm · ${esc(staff.users.find(u=>u.id===staffStudent)?.nickname||t('Học sinh'))}</h2>${historyTable(staffAttempts,true)}</section>`:''}`;}
function staffAttemptView(){const a=selectedStaffAttempt.attempt,e=allExams.find(e=>e.id===a.exam_id);if(!e)return ui`<section class="management-block staff-attempt"><h2>Không tìm thấy đề</h2><p class="empty-copy">Attempt ${esc(a.id)} · exam ${esc(a.exam_id||'')}</p></section>`;const p=e.reading.find(p=>p.manual),r=selectedStaffAttempt.review,v=r?.teacher_override||r?.original;return ui`<section class="management-block staff-attempt"><div class="eyebrow">${a.submitted_at?t('Đã nộp bài'):t('Đang làm bài')} · ${esc(e.level||'')} · ${esc(e.number||'')}</div><h2>${esc(e.title)}</h2>${a.result?scoreCards(a.result,e.levelKey):ui`<p>Bài chưa nộp.</p>`}${submittedExamReview(e,a)}${p?e.reading.filter(p=>p.manual).flatMap(p=>p.questions).map(q=>ui`<h3>${esc(q.prompt)}</h3><p class="submitted-writing">${esc(a.writing[q.id]||'Chưa viết')}</p>`).join(''):''}${v?ui`${feedbackView(r)}<details><summary>Điều chỉnh nhận xét Writing</summary><form id="override-form" class="management-form" data-attempt="${a.id}"><label>Mức độ hoàn thành<textarea name="completion" required>${esc(v.completion)}</textarea></label><div id="correction-editors">${v.corrections.map((c,i)=>ui`<fieldset data-correction="${i}"><legend>Lỗi ${i+1}</legend><label>Bé viết<textarea name="original-${i}">${esc(c.original)}</textarea></label><label>Câu sửa<textarea name="corrected-${i}">${esc(c.corrected)}</textarea></label><label>Giải thích<textarea name="explanation-${i}">${esc(c.explanation)}</textarea></label><button type="button" class="btn ghost" data-action="remove-correction">Bỏ mục này</button></fieldset>`).join('')}</div><button type="button" class="btn" data-action="add-correction">Thêm lỗi cần sửa</button><label>Gợi ý từ vựng (mỗi dòng một gợi ý)<textarea name="vocabulary">${esc(v.vocabulary.join('\n'))}</textarea></label>${v.maxScore===6?v.itemScores.map((score,i)=>ui`<label>Câu ${i+1}<select name="item-${i}"><option value="0" ${score===0?'selected':''}>0</option><option value="1" ${score===1?'selected':''}>1</option></select></label>`).join(''):ui`<label>Điểm /5<input name="score" type="number" min="0" max="5" value="${v.score}" required></label>`}<label>Bài tham khảo<textarea name="sample">${esc(v.sample)}</textarea></label><label>Lý do điều chỉnh<textarea name="reason" required maxlength="1000"></textarea></label><p class="form-error" role="alert"></p><button class="btn primary">Lưu nhận xét giáo viên</button></form></details><details><summary>Lịch sử nhận xét</summary><div id="review-audit">${button('Xem lịch sử','review-audit','',ui`data-id="${a.id}"`)}</div></details>`:p?ui`<p class="empty-copy">${e.writingAssessment==='teacher'?'Writing KET được lưu riêng để giáo viên xem và chấm.':'Chưa có nhận xét bài viết. Học sinh có thể yêu cầu nhận xét sau khi nộp bài.'}</p>`:''}</section>`;}
function persist(){if(!attempt)return;try{sessionStorage.setItem(localKey(),JSON.stringify({id:attempt.id,answers,writing,updated:Date.now()}));}catch{}}
function restoreDraft() {
 if (!attempt || attempt.submitted_at) return;
 try {
  const local = JSON.parse(sessionStorage.getItem(localKey()));
  if (local?.id===attempt.id && local.updated>new Date(attempt.updated_at).getTime()) {
   answers=local.answers;writing=local.writing;
  }
 } catch {}
}
function scheduleSave(){persist();saveMessage=t('Saving…');if(byId('save-status'))byId('save-status').textContent=t(saveMessage);updateExerciseProgress();clearTimeout(draftTimer);draftTimer=setTimeout(()=>{pendingDraft=saveDraft();},650);}
async function saveDraft(){if(!attempt||screen!=='exam'||attempt.submitted_at)return;try{await api('draft',{id:attempt.id,data:{answers,writing}});saveMessage=t('Saved');}catch{saveMessage='Saved here. Reconnect to save your progress.';}if(byId('save-status'))byId('save-status').textContent=t(saveMessage);}
async function begin(){if(busy)return;busy=true;let created=false;render();try{const data=await api('attempts',{data:{examId:exam.id}});attempt=data.attempt;created=data.created===true;answers=attempt.answers||{};writing=attempt.writing||{};restoreDraft();selectedName='';undo=[];partIndex=0;skill='reading';screen='exam';errorMessage='';saveMessage=t('Saved');}catch(e){notify(e);}finally{busy=false;render();if(created)analytics.attempt('exam_started',exam.levelKey,false);}}
async function submitAttempt(){if(busy)return;busy=true;const submitButton=modal.querySelector('[data-action="confirm-submit"]');const submitLabel=submitButton?.textContent;if(submitButton){submitButton.disabled=true;submitButton.textContent=t('Submitting…');}clearTimeout(draftTimer);persist();try{if(pendingDraft)await pendingDraft;const response=await api('submit',{id:attempt.id,data:{answers,writing}});attempt=response.attempt;review=null;await refreshHistory();modal.close();navigate('result',{replace:true});if(response.completed===true)analytics.attempt('exam_completed',exam.levelKey,!!attempt.assignment_id);loadBoard();if(session.user?.role==='student'&&exam.writingAssessment!=='teacher'&&exam.reading.some(p=>p.manual))assess();}catch(e){notify(e);const status=modal.querySelector('[role="alert"]');if(status)status.textContent=t(e.message);}finally{busy=false;if(submitButton?.isConnected){submitButton.disabled=false;submitButton.textContent=submitLabel;}}}
async function assess(){if(review?.status==='processing')return;const attemptId=attempt.id;try{review={status:'processing',updated_at:new Date().toISOString()};render();const response=await api('writing',{id:attemptId,data:{}});if(attempt?.id!==attemptId)return;review=response.review;if(screen==='result'){render();if(review?.status==='processing')pollReview();}}catch(e){if(attempt?.id!==attemptId)return;review={status:'failed'};if(screen==='result')render();notify(e);}}
async function pollReview(){clearTimeout(reviewTimer);if(screen!=='result'||!attempt)return;reviewTimer=setTimeout(async()=>{try{const data=await api('attempt',{id:attempt.id});review=data.review;if(review?.status==='processing'&&Date.now()-new Date(review.updated_at).getTime()>125000)review={...review,status:'failed'};if(screen==='result'){render();if(review?.status==='processing')pollReview();}}catch{}},5000);}
function selectName(name,redraw=true){selectedName=name;if(redraw)render();else{root.querySelectorAll('[data-name]').forEach(el=>{el.setAttribute('aria-pressed',el.dataset.name===name);el.querySelector('rect')?.classList.toggle('chosen',el.dataset.name===name);});}}
function connect(name,id){const p=currentPart(),s=p.interaction;name=name||selectedName;if(!name||name===s.example.name||id===s.example.target)return;const next={...answers[p.id]};for(const key of Object.keys(next))if(next[key]===id)delete next[key];next[name]=id;if(Object.keys(next).length>5){announce('Draw five lines. Erase a line before adding another name.');return;}answers[p.id]=next;selectedName=name;scheduleSave();render();announce(ui`${name} linked. You can change the line.`);}
function pictureSnapshot(){undo.push(JSON.stringify(answers[currentPart().id]||{}));if(undo.length>20)undo.shift();}
function selectRegion(id){const p=currentPart(),areas=answers[p.id]||{};if(tool==='erase'){pictureSnapshot();const next={...areas};delete next[id];answers[p.id]=next;scheduleSave();render();return;}if(tool==='write'){wordArea=id;render();byId('picture-word-input')?.focus({preventScroll:true});return;}
 const painted=Object.values(areas).filter(v=>v.color).length;if(!areas[id]?.color&&painted>=p.interaction.paintCount){const message=ui`You have coloured ${p.interaction.paintCount} objects. Erase one to change it.`,notice=byId('picture-feedback');notice.textContent=message;notice.hidden=false;announce(message);return;}pictureSnapshot();answers[p.id]={...areas,[id]:{...areas[id],color}};scheduleSave();render();}
const timeLabel=t=>ui`${Math.floor(t/60).toString().padStart(2,'0')}:${Math.floor(t%60).toString().padStart(2,'0')}`;
function audioUI(){const play=byId('audio-play');if(play){play.textContent=audio.paused?'▶':'❚❚';play.setAttribute('aria-label',audio.paused?t('Play audio'):t('Pause audio'));}const seek=byId('audio-seek');if(seek){seek.max=Number.isFinite(audio.duration)?audio.duration:1;seek.value=audio.currentTime||0;seek.disabled=!Number.isFinite(audio.duration);}if(byId('audio-time'))byId('audio-time').textContent=ui`${timeLabel(audio.currentTime||0)} / ${Number.isFinite(audio.duration)?timeLabel(audio.duration):'--:--'}`;}
function syncAudio(){if(screen!=='exam'||skill!=='listening'||!exam.audio[partIndex]){audio.pause();return;}const src='assets/'+exam.audio[partIndex]+'?v='+(exam.audioVersion||exam.version);if(src!==audioSource){audio.pause();audioSource=src;audio.src=src;audio.load();}audioUI();}
async function play(){try{await audio.play();if(byId('audio-error'))byId('audio-error').hidden=true;}catch{showAudioError();}}
function showAudioError(){if(byId('audio-error')){byId('audio-error').hidden=false;byId('audio-error').textContent='Unable to play this recording. Check your connection and try again.';}}
for(const event of ['loadedmetadata','durationchange','play','pause','timeupdate','ended'])audio.addEventListener(event,audioUI);audio.addEventListener('error',showAudioError);
document.addEventListener('input',event=>{const el=event.target;if(storylandEditions.get(screen)?.handleInput(event))return;if(el.id==='catalog-search'){query=el.value;limit=6;clearTimeout(catalogSearchTimer);catalogSearchTimer=setTimeout(()=>{const target=byId('catalog-results');if(el.isConnected&&target)target.innerHTML=catalogResults();},250);return;}if(el.dataset.question){answers[el.dataset.question]=el.value;scheduleSave();}if(el.dataset.writing){writing[el.dataset.writing]=el.value;const count=byId('words-'+el.dataset.writing);if(count)count.textContent=wordCount(el.value)+' words · Write '+(count.dataset.minWords||20)+' or more words';scheduleSave();}if(el.id==='audio-seek'&&Number.isFinite(audio.duration))audio.currentTime=Number(el.value);
 if(el.dataset.wordRegion){const p=currentPart(),areas=answers[p.id]||{},id=el.dataset.wordRegion;const count=Object.values(areas).filter(v=>v.word).length;if(!areas[id]?.word&&el.value.trim()&&count>=p.interaction.writeCount){el.value='';announce('Erase an existing word before writing in a new place.');return;}if(!el.dataset.snapshot){pictureSnapshot();el.dataset.snapshot='true';}answers[p.id]={...areas,[id]:{...areas[id],word:el.value}};scheduleSave();root.querySelectorAll(ui`[data-region="${id}"] .picture-word`).forEach(node=>node.textContent=el.value);}
});
document.addEventListener('change',async event=>{if(storylandEditions.get(screen)?.handleChange(event))return;if(event.target.id==='assignment-level'){const field=modal.querySelector('#assignment-exam-field');if(field){field.outerHTML=assignmentExamField(allExams,event.target.value);enhanceSelects(modal);}return;}if(event.target.id==='activity-status'||event.target.id==='activity-student'){activityStatus=byId('activity-status').value;activityStudent=byId('activity-student').value;activityOffset=0;byId('activity-results').textContent=t('Đang tải nhật ký…');if(await loadActivity()){const target=byId('activity-results');if(target)target.innerHTML=activityResults();}}if(event.target.id==='board-level'){boardLevel=event.target.value;boardExam=allExams.find(e=>e.levelKey===boardLevel).id;render();loadBoard();}if(event.target.id==='board-exam'){boardExam=event.target.value;loadBoard();}});
document.addEventListener('click', event => {
 const link = event.target.closest?.('a[href]');
 if (link && !event.defaultPrevented) analytics.link(link.href);
});
document.addEventListener('click',async event=>{const el=event.target.closest('[data-action]');if(!el||el.disabled)return;const {action,value,id}=el.dataset;event.preventDefault();try{
 if(action==='ui-language'){setLanguage(getLanguage()==='vi'?'en':'vi');return;}
 if(action==='vocab'){await vocab.open();navigate('vocab');return;}
 if(action==='storyland'){navigate('storyland');return;}
 if(action==='shadowing'){shadowing.selectLesson('');navigate('shadowing');return;}
 if(action.startsWith('storyland-')){await storylandEditions.get(screen)?.handleAction(action,el.dataset);return;}
 if(action==='my-assignments'){await refreshAssignments();navigate('assignments');return;}
 if(action==='refresh-assignments'){el.disabled=true;await refreshAssignments();render();return;}
 if(action==='refresh-classes')return loadStaff();
 if(action==='staff-section'){staffSection=value;render();return;}
 if(action==='clear-staff-attempt'){selectedStaffAttempt=null;staffSection='activity';render();return;}
 if(action==='new-class')return openClassModal(newClassForm(staff.users));
 if(action==='assign-teacher')return openClassModal(teacherForm(staff.classes.find(c=>c.id===id),staff.users,staff.classStaff||[]));
 if(action==='rename-class')return openClassModal(renameClassForm(staff.classes.find(c=>c.id===id)));
 if(action==='archive-class')return openClassModal(removalConfirmation(staff.classes.find(c=>c.id===id)));
 if(action==='remove-member')return openClassModal(removalConfirmation(staff.classes.find(c=>c.id===el.dataset.class),staff.users.find(u=>u.id===id)));
 if(action==='move-student')return openClassModal(moveStudentForm(staff.users.find(u=>u.id===id),staff.classes.find(c=>c.id===el.dataset.class),staff.classes));
 if(action==='confirm-archive-class'){await api('class-edit',{id:el.dataset.class,data:{action:'archive',confirm:true}});modal.close();await loadStaff();return;}
 if(action==='confirm-remove-member'){await api('class-member',{id:el.dataset.class,data:{action:'remove',studentId:id,confirm:true}});modal.close();await loadStaff();return;}
 if(action==='restore-class'){await api('class-edit',{id,data:{action:'restore'}});await loadStaff();return;}
 if(action==='class-enroll'){openClassModal(enrollForm(staff.classes.find(c=>c.id===id),staff));mountStudentPicker(modal,staff,id);return;}
 if(action==='new-assignment')return openClassModal(assignmentForm({cls:staff.classes.find(c=>c.id===id),exams:allExams}));
 if(action==='edit-assignment'){const a=classAssignments.find(a=>a.id===id);return openClassModal(assignmentForm({cls:staff.classes.find(c=>c.id===a.class_id),exams:allExams,assignment:a}));}
 if(action==='assignment-results'){el.disabled=true;const report=await api('assignment',{id});el.disabled=false;return openClassModal(assignmentReport(report,allExams),'class-results-dialog');}
 if(action==='start-assignment'){el.disabled=true;const data=await api('assignment-start',{id,data:{}});attempt=data.attempt;exam=allExams.find(e=>e.id===attempt.exam_id);answers=attempt.answers||{};writing=attempt.writing||{};review=null;skill='reading';partIndex=0;selectedName='';undo=[];restoreDraft();navigate(attempt.submitted_at?'result':'exam');if(data.created===true)analytics.attempt('exam_started',exam.levelKey,true);if(attempt.submitted_at)loadBoard();return;}
 if(action==='catalog'){category='all';navigate('catalog');return;}
 if(action==='library-level'){category=value;limit=6;navigate('catalog');byId('catalog')?.scrollIntoView({block:'start'});return;}
 if(action==='my-history'){if(session.user&&session.user.role!=='student'){await loadStaff();byId('staff-activity')?.scrollIntoView({block:'start'});return;}await refreshHistory();navigate('history');return;}
 if(action==='refresh-history'){el.disabled=true;await refreshHistory();render();return;}
 if(['refresh-activity','activity-previous','activity-next'].includes(action)){el.disabled=true;if(action==='activity-previous')activityOffset=Math.max(0,activityOffset-50);if(action==='activity-next')activityOffset+=50;if(await loadActivity()){const target=byId('activity-results');if(target)target.innerHTML=activityResults();}el.disabled=false;return;}
 if(action==='guest-register'){openGuestRegistration();return;}
 if(action==='login')return showLogin();
 if(action==='logout'){await signOut();return;}
 if(action==='close-modal'){modal.close();return;}
 if(action==='open-test'){exam=allExams.find(e=>e.id===el.dataset.exam)||exam;attempt=null;partIndex=0;skill='reading';navigate('intro');return;}
 if(action==='category'||action==='level-card'){category=value;limit=6;render();if(action==='level-card')byId('catalog').scrollIntoView({block:'start'});return;}
 if(action==='more-tests'){limit+=6;byId('catalog-results').innerHTML=catalogResults();return;}
 if(action==='clear-catalog'){query='';category='all';limit=6;render();byId('catalog-search').focus({preventScroll:true});return;}
 if(action==='help'){const en=getLanguage()==='en';return openModal(ui`<h2>${en?t('Choose a level'):t('Chọn cấp độ phù hợp')}</h2><div class="level-help-list"><p><strong>Pre A1 Starters</strong><span>${en?t('Start with familiar words and simple sentences.'):t('Bắt đầu với từ vựng quen thuộc và câu đơn giản.')}</span></p><p><strong>A1 Movers</strong><span>${en?'Build confidence with longer texts and recordings.':t('Luyện thêm với đoạn văn và bài nghe dài hơn.')}</span></p><p><strong>A2 Flyers</strong><span>${en?'Try more detailed texts and an open writing task.':t('Thử sức với nội dung nhiều chi tiết và bài viết mở.')}</span></p><p><strong>A2 Key (KET)</strong><span>${en?'Practise real-life messages, longer reading, email and story writing.':'Luyện đọc thông báo, bài đọc dài hơn, viết email và viết truyện.'}</span></p></div><p>${en?'Choose the level you are currently studying. The practice score is not a placement test.':t('Ưu tiên cấp độ bé đang học. Điểm luyện tập không dùng để xác định trình độ Cambridge chính thức.')}</p>${button(en?t('Close'):t('Đã hiểu'),'close-modal','primary')}`);}
 if(action==='start')return begin();
 if(['skill','part','previous','next','resume-skill'].includes(action)){
  if(screen!=='exam'||busy)return;
  if(action==='resume-skill'){
   if(!exerciseSkills.includes(value))return;
   if(modal.open)modal.close();
   return goToIncompleteSkill(value);
  }
  if(action==='skill'){
   if(exerciseSkills.includes(value))changeExercisePart(value,0);
   return;
  }
  if(action==='next'&&partIndex===exam[skill].length-1){
   const other=otherExerciseSkill();
   if(exerciseProgress(other).remaining)return goToIncompleteSkill(other);
   return openSubmit();
  }
  const next=action==='part'?Number(value):partIndex+(action==='next'?1:-1);
  if(Number.isInteger(next)&&exam[skill][next])changeExercisePart(skill,next);
  return;
 }
 if(action==='answer'){answers[el.dataset.question]=value;scheduleSave();render();return;}
 if(action==='play'){if(audio.paused)await play();else audio.pause();return;}
 if(action==='restart-audio'){audio.currentTime=0;return play();}
 if(action==='picture-tool'){tool=value;wordArea='';render();return;}
 if(action==='picture-colour'){color=value;render();return;}
 if(action==='finish-word'){wordArea='';render();return;}
 if(action==='undo-picture'&&undo.length){answers[currentPart().id]=JSON.parse(undo.pop());scheduleSave();render();return;}
 if(action==='remove-line'){if(selectedName){const next={...answers[currentPart().id]};delete next[selectedName];answers[currentPart().id]=next;scheduleSave();render();}return;}
 if(['review-exam','review-skill','review-part','review-picture'].includes(action)){handleExamReview(action,value);return;}
 if(action==='zoom-page'){openModal(ui`<div class="zoom-header"><h2>Question page</h2>${button(t('Close'),'close-modal')}</div>${image(el.dataset.image,'Enlarged question page','zoom-image')}`,'zoom-dialog');return;}
 if(action==='zoom-picture'){openModal(ui`<div class="zoom-header"><h2>Picture</h2>${button(t('Close'),'close-modal')}</div><p>Close this view to draw, colour or write.</p>${currentPart().interaction.type==='match'?matchScene(currentPart(),answers[currentPart().id]||{},''):paintScene(currentPart(),answers[currentPart().id]||{})}`,'zoom-dialog picture-zoom');return;}
 if(action==='submit')return openSubmit();if(action==='confirm-submit')return submitAttempt();
 if(action==='retry'){attempt=null;answers={};writing={};review=null;return begin();}
 if(action==='assess-writing'){if(review?.status===t('completed'))return byId('ai-feedback')?.scrollIntoView({block:'start'});return assess();}
 if(action==='board'||action==='dashboard'){if(action==='dashboard')await refreshHistory();navigate(action==='board'?'board':'dashboard');if(action==='board')loadBoard();return;}
 if(action==='load-attempt'){const data=await api('attempt',{id});attempt=data.attempt;exam=allExams.find(e=>e.id===attempt.exam_id);answers=attempt.answers;writing=attempt.writing;review=data.review;restoreDraft();if(attempt.submitted_at){navigate('result');loadBoard();}else navigate('exam');return;}
 if(action==='staff')return loadStaff();
 if(action==='staff-history'){staffSection='activity';staffStudent=id;staffAttempts=(await api('history',{id})).attempts;selectedStaffAttempt=null;render();return;}
 if(action==='staff-attempt'){if(modal.open)modal.close();await openStaffAttempt(id);return;}
 if(action==='review-audit'){const data=await api('review-audit',{id});byId('review-audit').innerHTML=data.audit.length?data.audit.map(a=>ui`<p>${esc(new Date(a.created_at).toLocaleString('vi-VN'))} · ${esc(a.reason)} · ${a.previous_value?.score??'—'} → ${a.new_value.score}</p>`).join(''):ui`<p>Chưa có điều chỉnh.</p>`;return;}
 if(action==='remove-correction'){el.closest('[data-correction]').remove();return;}
 if(action==='add-correction'){const container=byId('correction-editors');const indices=[...container.querySelectorAll('[data-correction]')].map(n=>Number(n.dataset.correction));const i=Math.max(-1,...indices)+1;container.insertAdjacentHTML('beforeend',ui`<fieldset data-correction="${i}"><legend>Lỗi ${i+1}</legend><label>Bé viết<textarea name="original-${i}"></textarea></label><label>Câu sửa<textarea name="corrected-${i}"></textarea></label><label>Giải thích<textarea name="explanation-${i}"></textarea></label><button type="button" class="btn ghost" data-action="remove-correction">Bỏ mục này</button></fieldset>`);return;}
 if(action==='edit-user'){const u=staff.users.find(u=>u.id===id);return openModal(ui`<h2>Sửa tài khoản ${esc(displayCode(u.username))}</h2><form id="edit-user-form" class="management-form" data-id="${u.id}"><label>Biệt danh<input name="nickname" value="${esc(u.nickname)}" required></label><label>Trạng thái<select name="active"><option value="true" ${u.active?'selected':''}>Hoạt động</option><option value="false" ${!u.active?'selected':''}>Khóa tài khoản</option></select></label><label>Mật khẩu mới (để trống nếu không đổi)<input type="password" name="password" minlength="3" autocomplete="new-password"></label><p class="form-error" role="alert"></p><button class="btn primary">Lưu</button>${button(t('Hủy'),'close-modal')}</form>`);}
 if(action==='unlock-students'){const count=(staff?.users||[]).filter(u=>u.role==='student'&&!u.active).length;return openModal(ui`<h2>Mở khóa tất cả tài khoản học viên?</h2><p>Sẽ đặt lại trạng thái <strong>Hoạt động</strong> cho <strong>${count}</strong> tài khoản học viên đang bị khóa. Tài khoản giáo viên và quản trị viên không bị ảnh hưởng.</p><div class="dialog-actions">${button(t('Hủy'),'close-modal')}${button('Xác nhận mở khóa','confirm-unlock-students','primary')}</div>`);}
 if(action==='confirm-unlock-students'){await api('unlock-students',{data:{confirm:true}});modal.close();await loadStaff();announce('Đã mở khóa tài khoản học viên.');return;}
 }catch(e){el.disabled=false;notify(e);}});
function openSubmit(){
 if(screen!=='exam'||!attempt||busy)return;
 const remaining=exerciseSkills.map(exerciseProgress).filter(p=>p.remaining);
 const target=remaining.find(p=>p.id!==skill)??remaining[0];
 const prompt=exerciseCopy('Nộp bài luyện?', 'Submit your practice?');
 const scoring=exerciseCopy('Câu bỏ trống được tính 0 điểm. Phần viết tự luận được chấm riêng.', 'Unanswered questions receive zero. Open writing is assessed separately.');
 const stay=exerciseCopy('Làm tiếp','Keep working');
 const continueLabel=target?.id===skill?exerciseCopy('Đến Part còn thiếu','Go to unfinished part'):target?continueSkillLabel(target.id):stay;
 const continueButton=target?button(continueLabel,'resume-skill','primary',`data-value="${target.id}" autofocus`):button(stay,'close-modal','', 'autofocus');
 const submitLabel=target?exerciseCopy('Vẫn nộp bài','Submit anyway'):t('Submit and view results');
 openModal(ui`<h2>${prompt}</h2>${target?ui`<ul class="submit-progress" aria-label="${exerciseCopy('Các câu còn trống','Unanswered questions')}">${remaining.map(p=>ui`<li><strong>${exerciseSkillLabel(p.id)}</strong><span>${p.answered===0?exerciseCopy('Chưa bắt đầu','Not started'):exerciseCopy('Đang làm','In progress')} · ${p.remaining} ${exerciseCopy('câu chưa trả lời','unanswered')}</span></li>`).join('')}</ul>`:''}<p>${scoring}</p><p role="alert" class="form-error"></p><div class="dialog-actions">${target?button(exerciseCopy('Ở lại Part này','Stay on this part'),'close-modal','ghost'):''}${continueButton}${button(submitLabel,'confirm-submit',target?'':'primary')}</div>`,'submit-dialog');
}
document.addEventListener('submit',async event=>{const form=event.target;if(!['login-form','password-form','create-user-form','create-class-form','enroll-form','settings-form','sync-lock-form','edit-user-form','override-form','class-teacher-form','assignment-form','class-rename-form','class-move-form'].includes(form.id))return;event.preventDefault();const submit=form.querySelector('button[type="submit"],button:not([type])');if(submit?.disabled)return;const data=Object.fromEntries(new FormData(form));const error=form.querySelector('.form-error');if(error)error.textContent='';if(submit)submit.disabled=true;
 try{
  if(form.id==='login-form'||form.id==='password-form'){await submitAuth(form.id==='login-form'?'login':'password',data);return;}
  if(form.id==='class-rename-form'){await api('class-edit',{id:form.dataset.class,data:{action:'rename',name:data.name}});modal.close();await loadStaff();return;}
  if(form.id==='class-move-form'){await api('class-member',{id:form.dataset.class,data:{action:data.mode,studentId:form.dataset.student,targetClassId:data.targetClassId}});modal.close();await loadStaff();return;}
  if(form.id==='enroll-form'){
   const ids=selectedStudents();if(!ids.length)throw new Error(getLanguage()==='en'?'Select at least one learner.':'Vui lòng chọn ít nhất một học viên.');
   const results=[];for(let i=0;i<ids.length;i+=4){results.push(...await Promise.allSettled(ids.slice(i,i+4).map(studentId=>api('enroll',{data:{classId:data.classId,studentId}}))));if(submit)submit.textContent=(getLanguage()==='en'?'Adding ':'Đang thêm ')+Math.min(i+4,ids.length)+'/'+ids.length;}
   const failed=ids.filter((_,i)=>results[i].status==='rejected');staff=await api('staff');await refreshAssignments();render();
   const cls=staff.classes.find(c=>c.id===data.classId);if(failed.length){openClassModal(enrollForm(cls,staff));mountStudentPicker(modal,staff,cls.id);setSelectedStudents(failed);modal.querySelector('.form-error').textContent=(getLanguage()==='en'?'Added ':'Đã thêm ')+(ids.length-failed.length)+'/'+ids.length+'. '+(getLanguage()==='en'?'Some learners could not be added. Retry the remaining selection.':'Một số học viên chưa thêm được. Hãy thử lại các học viên còn được chọn.');}
   else openClassModal(`<h2>${getLanguage()==='en'?'Learners added':'Đã thêm học viên'}</h2><p>${getLanguage()==='en'?'Added ':'Đã thêm '}${ids.length} ${getLanguage()==='en'?'learners to ':'học viên vào lớp '}<strong>${esc(cls.name)}</strong>.</p>${button(getLanguage()==='en'?'Add more':'Thêm tiếp','class-enroll','primary',`data-id="${cls.id}"`)}`);return;
  }
  if(form.id==='class-teacher-form'){const fields=new FormData(form);await api('class-staff',{id:form.dataset.class,data:{classCode:data.classCode,teacherIds:[data.teacherId,...fields.getAll('coTeacherIds')].filter(Boolean),assistantIds:fields.getAll('assistantIds')}});modal.close();await loadStaff();return;}
  if(form.id==='assignment-form'){const dueAt=new Date(data.dueAt+':00+07:00').toISOString();if(form.dataset.assignment)await api('assignment',{id:form.dataset.assignment,data:{dueAt}});else await api('assignments',{data:{classId:form.dataset.class,examId:data.examId,title:data.title,instructions:data.instructions,dueAt}});modal.close();await loadStaff();return;}
  if(form.id==='create-user-form')await api('users',{data});
  if(form.id==='create-class-form')await api('classes',{data});
  if(form.id==='settings-form')await api('settings',{data:{dailyAiLimit:Number(data.dailyAiLimit)}});
  if(form.id==='sync-lock-form')await api('settings',{data:{rosterSyncAutoLock:data.rosterSyncAutoLock==='true'}});
  if(form.id==='edit-user-form'){await api('user',{id:form.dataset.id,data:{nickname:data.nickname,active:data.active==='true',...(data.password?{password:data.password}:{})}});modal.close();}
  if(form.id==='override-form'){const old=selectedStaffAttempt.review.teacher_override||selectedStaffAttempt.review.original;const itemScores=old.maxScore===6?old.itemScores.map((_,i)=>Number(data['item-'+i])):[];const value={completion:data.completion,corrections:[...form.querySelectorAll('[data-correction]')].map(node=>{const i=node.dataset.correction;return {original:data['original-'+i],corrected:data['corrected-'+i],explanation:data['explanation-'+i]};}),vocabulary:data.vocabulary.split('\n').map(s=>s.trim()).filter(Boolean),score:old.maxScore===6?itemScores.reduce((a,b)=>a+b,0):Number(data.score),maxScore:old.maxScore,sample:data.sample,itemScores};await api('review-override',{id:form.dataset.attempt,data:{review:value,reason:data.reason}});selectedStaffAttempt=await api('attempt',{id:form.dataset.attempt});render();return;}
  if(['create-class-form','enroll-form'].includes(form.id)&&modal.open)modal.close();await loadStaff();announce('Saved.');
 }catch(e){if(error)error.textContent=t(e.message);else notify(e);}finally{if(submit?.isConnected)submit.disabled=false;}
});
window.addEventListener('wewin-signin',showLogin);
window.addEventListener('pageshow', event => {
 if (event.persisted && screen === 'shadowing') render();
});
window.addEventListener('wewin-vocab',async()=>{await vocab.open();navigate('vocab');});
window.addEventListener('popstate', async () => {
 const p = new URLSearchParams(location.search), next = p.get('screen');
 if (next !== screen) {
  storylandEditions.get(screen)?.stop();
  if (screen === 'vocab') vocab.stop();
  if (screen === 'shadowing') shadowing.stop();
 }
 if (next === 'vocab') {
  replaceRoute = true;
  screen = next;
  await vocab.open(p.get('game'), p.get('unit'));
  render();
 } else if (next === 'shadowing') {
  shadowing.selectLesson(p.get('lesson'));
  navigate(next,{replace:true});
 } else if (storylandEditions.has(next)) {
  replaceRoute = true;
  screen = next;
  await storylandEditions.get(next).restoreStory(p.get('story') || '');
  render();
 } else window.location.reload();
});
modal.addEventListener('cancel',event=>{if(session.user?.mustChangePassword)event.preventDefault();});
try{session=await api('session');}catch(e){session={user:null,registered:false,databaseReady:false};if(!isPublicLearningScreen(screen))errorMessage=t('Could not load your results. Please try again shortly.');}
if(!isPublicLearningScreen(screen)&&(session.user?.role==='teacher'||session.user?.role==='admin')){
 staff=await api('staff').catch(()=>null);await Promise.all([loadActivity(),refreshAssignments()]);screen='staff';
 const deepAttempt=initial.get('attempt');if(deepAttempt)await openStaffAttempt(deepAttempt,{scroll:false});
}
else if(screen==='exam'||screen==='result'){
 const attemptId=initial.get('attempt');if(attemptId&&session.registered){try{const data=await api('attempt',{id:attemptId});attempt=data.attempt;exam=allExams.find(e=>e.id===attempt.exam_id)||exam;answers=attempt.answers;writing=attempt.writing;review=data.review;restoreDraft();screen=attempt.submitted_at?'result':'exam';}catch{screen='intro';}}else screen='intro';
}
if(!isPublicLearningScreen(screen)&&!['assignments','catalog','intro','exam','result','staff','dashboard','history','board','login'].includes(screen))screen='catalog';
if(session.registered&&(!session.user||session.user.role==='student')&&!session.user?.mustChangePassword)await refreshHistory();
if(screen==='vocab')await vocab.open(initial.get('game'),initial.get('unit'));
partIndex=Math.min(partIndex,exam[skill].length-1);render();
guestGuard.setSession(session);
if(!session.registered&&!isPublicLearningScreen(screen)&&screen!=='login'){if(session.guestStatus==='idle_expired')expireGuest('idle_expired');else openGuestRegistration();}
if(session.user?.mustChangePassword)showPassword();
if(screen==='result'||screen==='board')loadBoard();if(screen==='result'&&review?.status==='processing')pollReview();
if(screen==='staff'&&selectedStaffAttempt)queueMicrotask(()=>document.querySelector('.staff-attempt')?.scrollIntoView({block:'start'}));
