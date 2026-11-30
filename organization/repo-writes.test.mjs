import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {assertLabWrite} from './repo-writes.mjs';

const agent='agent/case-'+'a'.repeat(24);
test('journals on roof-cloud-status and changes on agent/<caseId> are the only writes lab code may send',()=>{
  for(const ok of [{method:'GET',path:'/actions/runs/1'},{method:'POST',path:'/git/refs',body:{ref:'refs/heads/roof-cloud-status'}},
    {method:'PUT',path:'/contents/latest-work.json',body:{branch:'roof-cloud-status'}},{method:'POST',path:'/git/refs',body:{ref:'refs/heads/'+agent}},
    {method:'PUT',path:'/contents/autotrace2.js',body:{branch:agent}}])assert.equal(assertLabWrite(ok),true,JSON.stringify(ok));
  for(const bad of [{method:'PUT',path:'/contents/latest-work.json',body:{branch:'main'}},{method:'PUT',path:'/contents/latest-work.json',body:{}},
    {method:'PUT',path:'/contents/autotrace2.js',body:{branch:'roof-cloud-status'}},{method:'POST',path:'/git/refs',body:{ref:'refs/heads/main'}},
    {method:'POST',path:'/git/refs',body:{ref:'refs/heads/agent/anything'}},{method:'PUT',path:'/contents/.github/workflows/x.yml',body:{branch:agent}},
    {method:'PATCH',path:'/git/refs/heads/main',body:{sha:'1'}},{method:'POST',path:'/pulls',body:{head:agent,base:'main'}},
    {method:'DELETE',path:'/contents/latest-work.json',body:{branch:'roof-cloud-status'}},{method:'POST',path:'/merges',body:{base:'main'}}])
    assert.throws(()=>assertLabWrite(bad),{code:'LAB_WRITE_FORBIDDEN'},JSON.stringify(bad));
});
test('every lab module that calls the GitHub API sends its requests through the write guard',()=>{
  const dir=fileURLToPath(new URL('.',import.meta.url));
  const callers=readdirSync(dir).filter(f=>f.endsWith('.mjs')&&!f.endsWith('.test.mjs')&&f!=='repo-writes.mjs').filter(f=>readFileSync(dir+f,'utf8').includes('api.github.com'));
  assert.deepEqual(callers.sort(),['cloud-operations.mjs','pipeline-progress.mjs'],'A new GitHub caller must be reviewed and guarded.');
  for(const file of callers){const source=readFileSync(dir+file,'utf8');assert.match(source,/assertLabWrite\(\{method,path,body\}\)/,file);
    assert.doesNotMatch(source,/git push|\/pulls|\/merges/,file);}
});
