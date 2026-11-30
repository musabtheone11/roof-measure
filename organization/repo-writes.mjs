// The only repository writes lab code may make with a workflow token: sanitized journals (latest-*.json) on the
// roof-cloud-status branch, and agent-authored changes on agent/<caseId> branches (outside .github/). Everything else
// (main, any other branch, pull requests, ref updates, deletions) is refused before the request is sent. Branch rules
// in GitHub settings enforce the same boundary for code this guard does not cover.
export const STATUS_BRANCH='roof-cloud-status';
export const AGENT_BRANCH=/^agent\/case-[a-f0-9]{24}$/;
const JOURNAL=/^latest-[a-z]+\.json$/;
const fail=message=>{throw Object.assign(new Error(message),{code:'LAB_WRITE_FORBIDDEN'});};
export function assertLabWrite({method='GET',path,body}={}){
  const verb=String(method).toUpperCase(),route=String(path||'').split('?')[0];
  if(verb==='GET'||verb==='HEAD')return true;
  if(verb==='POST'&&route==='/git/refs'){
    const ref=typeof body?.ref==='string'?body.ref:'',branch=ref.startsWith('refs/heads/')?ref.slice(11):null;
    if(branch===STATUS_BRANCH||AGENT_BRANCH.test(branch||''))return true;
    fail(`Lab code may create only ${STATUS_BRANCH} or agent/<caseId> branches, not ${ref||'an unnamed ref'}`);
  }
  if(verb==='PUT'&&route.startsWith('/contents/')){
    const file=decodeURIComponent(route.slice('/contents/'.length)),branch=body?.branch;
    if(branch===STATUS_BRANCH&&JOURNAL.test(file))return true;
    if(AGENT_BRANCH.test(branch||'')&&!/^\.github(\/|$)/.test(file)&&!file.split('/').includes('..'))return true;
    fail(`Lab code may write only latest-*.json on ${STATUS_BRANCH} or non-workflow files on agent/<caseId>, not ${file} on ${branch||'the default branch'}`);
  }
  fail(`Lab code may not send ${verb} ${route} to the repository`);
}
