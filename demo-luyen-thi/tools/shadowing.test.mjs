import test from 'node:test';
import assert from 'node:assert/strict';
import {gradeShadowing, pickRecognition, transcriptLines} from '../shadowing-score.mjs';
import {startShadowingCapture, useRecordedSpeech} from '../shadowing-capture.mjs';
import {shadowingLessons, practiceRange, cueAtTime} from '../shadowing-lessons.mjs';
import {createShadowing} from '../shadowing.mjs';

test('the Shadowing library and lesson links resolve separately', () => {
  const view = createShadowing({initialLesson: 'removed-lesson'});
  const url = () => {
    const search = new URLSearchParams({screen: 'shadowing'});
    view.params(search);
    return '?' + search;
  };
  assert.equal(url(), '?screen=shadowing');
  view.selectLesson('GQhBXC8bPzM');
  assert.equal(url(), '?screen=shadowing&lesson=GQhBXC8bPzM');
  view.selectLesson('');
  assert.equal(url(), '?screen=shadowing');
  const openedFromLink = createShadowing({initialLesson:'_WnWyOvldsc'});
  const search = new URLSearchParams();
  openedFromLink.params(search);
  assert.equal(search.get('lesson'), '_WnWyOvldsc');
});

test('the seven production lessons have ordered timed text and usable clip groups', () => {
  assert.deepEqual(shadowingLessons.map(item=>item.id), [
    '_WnWyOvldsc','rzEbmps0jDc','Rwk9ZvWrRJE','UtaIa7tlvH4','yvAQjDJCCo8','7fgCMklj388','GQhBXC8bPzM',
  ]);
  assert.equal(shadowingLessons.reduce((n, lesson) => n + lesson.cues.length, 0), 183);
  for (const lesson of shadowingLessons) {
    let previousEnd = 0;
    for (const [i, cue] of lesson.cues.entries()) {
      assert.ok(cue.start >= previousEnd && cue.end > cue.start && cue.end <= lesson.duration);
      assert.ok(cue.text.trim() && cue.vi.trim());
      assert.equal(gradeShadowing(cue.text, cue.text).score, 100);
      assert.deepEqual(practiceRange(lesson.cues, i, false), {start:cue.start,end:cue.end,text:cue.text,last:i});
      const group = practiceRange(lesson.cues, i, true);
      assert.ok(group.last >= i && group.last <= i + 2);
      assert.ok(group.end - cue.start <= 22);
      assert.ok(group.text.split(/\s+/).length <= 44);
      previousEnd = cue.end;
    }
  }
});

test('follow along selects the current clip after playing or seeking and skips silent gaps', () => {
  const cues = [{start: 1, end: 4}, {start: 4, end: 8}, {start: 11, end: 15}];
  for (const [time, expected] of [[0,-1], [1,0], [3.99,0], [4,1], [8,-1], [10.99,-1], [11,2], [15,-1], [2,0]]) {
    assert.equal(cueAtTime(cues, time), expected, String(time));
  }
});

test('shadowing aligns spoken words without speaker labels, splitting around abbreviations', () => {
  assert.deepEqual(transcriptLines('Tony: Hello, Dr. Brown. How are you?\nJenny: I am fine.'), [
    {speaker:'Tony',text:'Hello, Dr. Brown.'},
    {speaker:null,text:'How are you?'},
    {speaker:'Jenny',text:'I am fine.'},
  ]);
  assert.equal(gradeShadowing('A: Their colour arrived at 8:30.', 'there color arrive at eight thirty').score, 100);
  assert.equal(gradeShadowing('Twelve children.', '12 children').score, 100);
  assert.equal(gradeShadowing('I want to go.', 'I went to go.').counts.incorrect, 1);
  assert.deepEqual(gradeShadowing('Hello Tony thanks goodbye.', 'Hello thanks goodbye now.').counts,
    {correct:3,incorrect:0,missing:1,extra:1});
  assert.equal(gradeShadowing('Hello.', 'Hello what are you doing?').score, 0);
  assert.equal(pickRecognition("What's your name?", [['Watts your game', "What's your name?"]]), "What's your name?");
});

test('recording merges speech sessions and releases the microphone after stopping', async t => {
  let recognition, starts = 0, trackStops = 0;
  const track = {stop() { trackStops++; }};
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {configurable:true,value:{mediaDevices:{getUserMedia:async () => ({getTracks:() => [track]})}}});
  globalThis.MediaRecorder = class {
    static isTypeSupported() { return true; }
    mimeType = 'audio/webm';
    state = 'inactive';
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      this.ondataavailable({data:new Blob(['fixture'])});
      this.onstop();
    }
  };
  globalThis.SpeechRecognition = class {
    constructor() { recognition = this; }
    start() { starts++; }
    stop() { this.onend(); }
    abort() {}
  };
  t.after(() => {
    if (saved) Object.defineProperty(globalThis, 'navigator', saved);
    else delete globalThis.navigator;
    delete globalThis.MediaRecorder;
    delete globalThis.SpeechRecognition;
  });
  const scope = new AbortController();
  const live = [];
  const capture = await startShadowingCapture({signal:scope.signal,onText:text=>live.push(text),onError:code=>assert.fail(code)});
  recognition.onresult({resultIndex:0,results:[[{transcript:'Hello'}]]});
  recognition.onend();
  await new Promise(resolve=>setTimeout(resolve,210));
  assert.equal(starts,2);
  recognition.onresult({resultIndex:0,results:[[{transcript:'Tony'}]]});
  const result = await capture.stop();
  assert.equal(live.at(-1),'Hello Tony');
  assert.deepEqual(result.segments,[['Hello'],['Tony']]);
  assert.equal(result.audio.size,7);
  assert.equal(trackStops,1);
  const mobileCapture = await startShadowingCapture({signal:new AbortController().signal,liveRecognition:false,onError:code=>assert.fail(code)});
  const mobile = await mobileCapture.stop();
  assert.equal(starts,2,'Recording on mobile must not start native speech recognition');
  assert.equal(mobile.audio.size,7);
  assert.deepEqual(mobile.segments,[]);
});

test('phone browsers and iPad desktop mode transcribe after recording', () => {
  assert.equal(useRecordedSpeech({userAgent:'Mozilla/5.0 (Linux; Android 14)'}),true);
  assert.equal(useRecordedSpeech({userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)'}),true);
  assert.equal(useRecordedSpeech({platform:'MacIntel',maxTouchPoints:5}),true);
  assert.equal(useRecordedSpeech({userAgent:'Mozilla/5.0 (Windows NT 10.0)'}),false);
});

test('a late microphone grant is closed after navigation cancels recording', async t => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let allow, stops = 0;
  Object.defineProperty(globalThis, 'navigator', {configurable:true,value:{mediaDevices:{getUserMedia:() => new Promise(resolve=>{allow=resolve;})}}});
  t.after(() => {
    if (saved) Object.defineProperty(globalThis, 'navigator', saved);
    else delete globalThis.navigator;
  });
  const scope = new AbortController();
  const pending = startShadowingCapture({signal:scope.signal});
  scope.abort();
  allow({getTracks:() => [{stop() { stops++; }}]});
  await assert.rejects(pending, {name:'AbortError'});
  assert.equal(stops, 1);
});
