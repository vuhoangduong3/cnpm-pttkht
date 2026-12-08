import {test} from 'node:test';
import assert from 'node:assert/strict';
import {grade,progress,filterQuestions,sessionScore,activity,dayKey,shuffle} from '../core.js';

const q={id:'q1',chapterId:'c1',gradable:true,type:'multiple_choice',prompt:'Một câu hỏi',options:[{id:'A',text:'A'},{id:'B',text:'B'},{id:'C',text:'C'}],correctAnswers:['A','C']};
const sub={id:'CNPM',questions:[q,{...q,id:'q2',chapterId:'c2',gradable:false,correctAnswers:[]}]};
const state=()=>({sessions:[],bookmarks:[],notes:{},essayDone:[],goal:20,version:1});
const attempt=(overrides={})=>({id:'s1',subject:'CNPM',mode:'practice',ids:['q1'],results:{q1:{selected:['A'],correct:false,at:'2026-12-08T03:00:00.000Z'}},...overrides});

test('multi-answer grading requires the exact set, without duplicates',()=>{
  assert.equal(grade(q,['C','A']),true);assert.equal(grade(q,['A']),false);assert.equal(grade(q,['A','B','C']),false);assert.equal(grade(q,['A','A']),false);assert.equal(grade(q,[]),false);
  assert.equal(grade({...q,gradable:false},['A']),null);
});
test('latest result wins even when sessions are stored out of chronological order',()=>{
  const s=state();s.sessions=[attempt({id:'new',results:{q1:{selected:['A','C'],correct:true,at:'2026-12-08T04:00:00.000Z'}}}),attempt()];
  assert.deepEqual(progress(s)['CNPM:q1'],{attempts:2,correct:true,at:'2026-12-08T04:00:00.000Z'});
  assert.equal(filterQuestions(sub,s,{mode:'wrong'}).length,0);assert.equal(filterQuestions(sub,s,{mode:'unseen'}).length,1);
});
test('unsubmitted exam cannot reveal progress; subjects with the same question ID remain separate',()=>{
  const s=state();s.sessions=[attempt({mode:'exam'}),attempt({id:'s2',subject:'SystemDesign'})];
  assert.equal(progress(s)['CNPM:q1'],undefined);assert.equal(progress(s)['SystemDesign:q1'].correct,false);
  s.sessions[0].finishedAt='2026-12-08T04:00:00.000Z';assert.equal(progress(s)['CNPM:q1'].correct,false);
});
test('filters combine chapter, search, bookmarks and valid exam answers',()=>{
  const s=state();s.bookmarks=['CNPM:q1'];
  assert.equal(filterQuestions(sub,s,{mode:'exam'}).length,1);
  assert.equal(filterQuestions(sub,s,{chapter:'c2',mode:'exam'}).length,0);
  assert.equal(filterQuestions(sub,s,{mode:'bookmarked',search:'MỘT'}).length,1);
  assert.equal(filterQuestions(sub,s,{search:'không tồn tại'}).length,0);
});
test('score excludes ungradable questions and activity groups local calendar days',()=>{
  const s=state();s.sessions=[attempt({results:{q1:{selected:['A'],correct:true,at:'2026-12-08T03:00:00.000Z'},q2:{selected:[],correct:null,at:'2026-12-08T03:01:00.000Z'}}})];
  assert.deepEqual(sessionScore(s.sessions[0]),{answered:2,graded:1,correct:1,percent:100});
  assert.equal(activity(s)[dayKey('2026-12-08T03:00:00.000Z')],2);
  const original=[1,2,3,4];assert.deepEqual(shuffle(original,()=>0),[2,3,4,1]);assert.deepEqual(original,[1,2,3,4]);
});
