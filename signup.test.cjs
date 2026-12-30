const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const calls = []
function load(file, mocks) {
  const code = ts.transpileModule(fs.readFileSync('app/api/webhooks/clerk/'+file+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  const out = {}
  new Function('exports','require','process','fetch',code)(out,k=>mocks[k]??require(k),{env:{VERCEL_ENV:'preview',CLERK_WEBHOOK_SECRET:'test',POSTHOG_TEST_PROJECT_KEY:'test'}},async (_,opts)=>{ calls.push(JSON.parse(opts.body)); if(calls.length===2) throw Error(); return {ok:true} })
  return out
}
const signup=load('signup',{'../../../providers/project':{projectKey:'prod'}})
const {POST}=load('route',{'./signup':signup,resend:{Resend:class{}},'next/headers':{headers:()=>({get:()=>'test'})},svix:{Webhook:class{verify(body){return JSON.parse(body)}}}})
require('node:test')('verified signup, retry, failure isolation and ignored events',async()=>{
  for(const type of ['user.updated','user.created','user.created']){
    const result=await POST({text:async()=>JSON.stringify({type,data:{id:'user_test'}})})
    assert.equal(result.status,200)
  }
  assert.equal(calls.length,2)
  assert.equal(calls[0].event,'signup_completed')
  assert.equal(calls[0].api_key,'test')
  assert.deepEqual(calls[0],calls[1])
})
